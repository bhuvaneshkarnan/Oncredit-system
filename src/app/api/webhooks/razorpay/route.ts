import { NextRequest, NextResponse } from 'next/server';
import { decryptSecret, sha256Hex } from '@/lib/crypto';
import { recordCustomerPayment, verifyRazorpaySignature } from '@/lib/payments/payment-service';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature');

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const eventType = String(payload.event ?? '');
  const payloadObj = (payload.payload as Record<string, unknown> | undefined) ?? {};
  const paymentEntity = (
    (payloadObj.payment as Record<string, unknown> | undefined)?.entity ?? {}
  ) as Record<string, unknown>;
  const linkEntity = (
    (payloadObj.payment_link as Record<string, unknown> | undefined)?.entity ?? {}
  ) as Record<string, unknown>;

  const notes = (linkEntity.notes ?? paymentEntity.notes ?? {}) as Record<string, string | undefined>;
  const orgId = notes.org_id;
  const customerId = notes.customer_id;

  const prisma = getPrisma();

  // Resolve tenant-specific webhook secret if configured, else fallback to global secret
  let secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
  if (orgId) {
    const orgSecret = await prisma.organizationSecret.findUnique({
      where: { orgId },
      select: { razorpayWebhookSecretEnc: true },
    });
    const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
    if (orgSecret?.razorpayWebhookSecretEnc && encKey) {
      secret = decryptSecret(orgSecret.razorpayWebhookSecretEnc, encKey);
    }
  }

  if (!secret || !verifyRazorpaySignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: 'Invalid Razorpay signature' }, { status: 401 });
  }

  if (!['payment_link.paid', 'payment.captured'].includes(eventType)) {
    return NextResponse.json({ received: true, ignoredEvent: eventType });
  }

  const razorpayPaymentId = String(paymentEntity.id ?? linkEntity.id ?? '');
  if (!orgId || !customerId || !razorpayPaymentId) {
    return NextResponse.json({ error: 'Missing org_id/customer_id notes on Razorpay payload' }, { status: 400 });
  }

  // Deduplicate webhook event
  try {
    await prisma.webhookEvent.create({
      data: {
        provider: 'razorpay',
        externalEventId: `${eventType}:${razorpayPaymentId}`,
        payloadHash: sha256Hex(rawBody),
        status: 'received',
      },
    });
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2002') {
      return NextResponse.json({ received: true, duplicate: true });
    }
    throw err;
  }

  const paise = Number(paymentEntity.amount ?? linkEntity.amount_paid ?? 0);
  const amountInr = paise / 100;
  const invoiceIds = (notes.invoice_ids ?? '').split(',').filter(Boolean);

  const result = await recordCustomerPayment({
    orgId,
    customerId,
    invoiceId: invoiceIds.length === 1 ? invoiceIds[0] : null,
    amount: amountInr,
    mode: 'upi',
    reference: razorpayPaymentId,
    viaLink: true,
    razorpayPaymentId,
    razorpayLinkId: linkEntity.id ? String(linkEntity.id) : null,
  });

  await prisma.webhookEvent.update({
    where: {
      provider_externalEventId: {
        provider: 'razorpay',
        externalEventId: `${eventType}:${razorpayPaymentId}`,
      },
    },
    data: { status: 'processed', processedAt: new Date() },
  });

  return NextResponse.json({ ok: true, ...result });
}
