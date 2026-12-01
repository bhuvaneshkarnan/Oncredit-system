import crypto from 'node:crypto';
import { getPayBaseUrl } from '@/lib/app-url';
import { decryptSecret } from '@/lib/crypto';
import { getPrisma } from '@/lib/prisma';

export interface CreatedPaymentLink {
  code: string;
  publicShortUrl: string;
  razorpayShortUrl: string | null;
  upiIntentFallback: string | null;
}

/**
 * Creates a tracked /p/[code] link backed by Razorpay Payment Links (when configured)
 * plus a zero-KYC Day-1 UPI Intent fallback (upi://pay?pa=...).
 */
export async function createPaymentShortLink(params: {
  orgId: string;
  customerId: string;
  invoiceIds: string[];
  amount: number;
  description: string;
}): Promise<CreatedPaymentLink> {
  const prisma = getPrisma();
  const [org, customer, secret] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: params.orgId },
      select: { name: true, upiId: true },
    }),
    prisma.customer.findUnique({
      where: { id: params.customerId },
      select: { name: true, normalizedPhone: true },
    }),
    prisma.organizationSecret.findUnique({
      where: { orgId: params.orgId },
      select: { razorpayKeyId: true, razorpayKeySecretEnc: true },
    }),
  ]);

  const code = `p_${crypto.randomBytes(5).toString('hex')}`;
  const upiIntentFallback = org?.upiId
    ? `upi://pay?pa=${encodeURIComponent(org.upiId)}&pn=${encodeURIComponent(
        org.name
      )}&am=${params.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(params.description.slice(0, 50))}`
    : null;

  let razorpayLinkId: string | null = null;
  let razorpayShortUrl: string | null = null;

  const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
  const rzpKeyId = secret?.razorpayKeyId ?? process.env.RAZORPAY_KEY_ID ?? null;
  const rzpSecret =
    secret?.razorpayKeySecretEnc && encKey
      ? decryptSecret(secret.razorpayKeySecretEnc, encKey)
      : process.env.RAZORPAY_KEY_SECRET ?? null;

  if (rzpKeyId && rzpSecret && params.amount >= 1) {
    try {
      const authHeader = 'Basic ' + Buffer.from(`${rzpKeyId}:${rzpSecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(params.amount * 100), // Razorpay expects paise
          currency: 'INR',
          upi_link: true,
          description: params.description.slice(0, 200),
          reference_id: code,
          customer: {
            name: customer?.name ?? 'Retailer',
            ...(customer?.normalizedPhone ? { contact: `+${customer.normalizedPhone}` } : {}),
          },
          notes: {
            org_id: params.orgId,
            customer_id: params.customerId,
            invoice_ids: params.invoiceIds.join(','),
            short_code: code,
          },
        }),
      });

      if (res.ok) {
        const json = (await res.json()) as { id?: string; short_url?: string };
        razorpayLinkId = json.id ?? null;
        razorpayShortUrl = json.short_url ?? null;
      } else {
        console.warn('[Razorpay] Payment link creation failed:', res.status, await res.text());
      }
    } catch (err) {
      console.warn('[Razorpay] Payment link network error:', err);
    }
  }

  await prisma.paymentShortLink.create({
    data: {
      code,
      orgId: params.orgId,
      customerId: params.customerId,
      invoiceIds: params.invoiceIds,
      amount: params.amount,
      razorpayLinkId,
      razorpayShortUrl,
      upiIntentFallback,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });

  const base = getPayBaseUrl();
  return {
    code,
    publicShortUrl: `${base}/p/${code}`,
    razorpayShortUrl,
    upiIntentFallback,
  };
}
