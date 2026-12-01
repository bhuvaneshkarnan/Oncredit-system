import crypto from 'node:crypto';
import { decryptSecret } from '@/lib/crypto';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { deriveInvoiceStatus } from '@/lib/erp/import-service';
import { formatINR } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';

export interface RecordPaymentInput {
  orgId: string;
  customerId: string;
  invoiceId?: string | null;
  amount: number;
  mode: 'upi' | 'cash' | 'cheque' | 'bank_transfer' | 'credit_note';
  reference?: string | null;
  date?: Date;
  enteredById?: string | null;
  viaLink?: boolean;
  razorpayPaymentId?: string | null;
  razorpayLinkId?: string | null;
}

export interface RecordPaymentResult {
  paymentId: string;
  allocatedInvoices: Array<{ invoiceId: string; invoiceNumber: string; allocatedAmount: number }>;
  remainingCustomerBalance: number;
  thankYouSent: boolean;
  duplicate?: boolean;
}

/**
 * Records a payment (manual or Razorpay webhook) and allocates it FIFO across open invoices.
 * Automatically closes settled invoices, evaluates pending promises, and triggers a thank-you template.
 */
export async function recordCustomerPayment(input: RecordPaymentInput): Promise<RecordPaymentResult> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const prisma = getPrisma();

  // Deduplicate Razorpay webhook retries before starting transaction
  if (input.razorpayPaymentId) {
    const existingPayment = await prisma.payment.findUnique({
      where: { razorpayPaymentId: input.razorpayPaymentId },
      select: { id: true },
    });
    if (existingPayment) {
      return {
        paymentId: existingPayment.id,
        allocatedInvoices: [],
        remainingCustomerBalance: 0,
        thankYouSent: false,
        duplicate: true,
      };
    }
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: {
        orgId: input.orgId,
        customerId: input.customerId,
        invoiceId: input.invoiceId ?? null,
        amount: input.amount,
        mode: input.mode,
        reference: input.reference ?? null,
        date: input.date ?? new Date(),
        enteredById: input.enteredById ?? null,
        viaLink: Boolean(input.viaLink),
        razorpayPaymentId: input.razorpayPaymentId ?? null,
        razorpayLinkId: input.razorpayLinkId ?? null,
      },
    });

    const candidateInvoices = await tx.invoice.findMany({
      where: {
        orgId: input.orgId,
        customerId: input.customerId,
        status: { in: ['open', 'partly_paid', 'disputed'] },
      },
      orderBy: { dueDate: 'asc' },
    });

    // Put explicitly targeted invoice first, then remaining FIFO by oldest dueDate
    const orderedInvoices = input.invoiceId
      ? [
          ...candidateInvoices.filter((i) => i.id === input.invoiceId),
          ...candidateInvoices.filter((i) => i.id !== input.invoiceId),
        ]
      : candidateInvoices;

    let remainingToAllocate = input.amount;
    const allocatedInvoices: Array<{
      invoiceId: string;
      invoiceNumber: string;
      allocatedAmount: number;
    }> = [];

    for (const inv of orderedInvoices) {
      if (remainingToAllocate <= 0) break;
      const openBal = Number(inv.balance);
      if (openBal <= 0) continue;

      const alloc = Math.min(remainingToAllocate, openBal);
      const nextPaid = Number(inv.paid) + (input.mode === 'credit_note' ? 0 : alloc);
      const nextCredit = Number(inv.creditNoteAmount) + (input.mode === 'credit_note' ? alloc : 0);
      const nextBalance = Math.max(Number(inv.amount) - nextPaid - nextCredit, 0);
      const nextStatus = deriveInvoiceStatus(inv.status, Number(inv.amount), nextPaid, nextCredit);

      await tx.invoice.update({
        where: { id: inv.id },
        data: {
          paid: nextPaid,
          creditNoteAmount: nextCredit,
          balance: nextBalance,
          status: nextStatus,
        },
      });

      await tx.paymentAllocation.create({
        data: {
          orgId: input.orgId,
          paymentId: payment.id,
          invoiceId: inv.id,
          allocatedAmount: alloc,
        },
      });

      allocatedInvoices.push({
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        allocatedAmount: alloc,
      });
      remainingToAllocate -= alloc;
    }

    // Recompute remaining total open balance for this customer
    const postInvoices = await tx.invoice.findMany({
      where: {
        orgId: input.orgId,
        customerId: input.customerId,
        status: { in: ['open', 'partly_paid', 'disputed'] },
      },
      select: { balance: true },
    });
    const remainingCustomerBalance = postInvoices.reduce((s, i) => s + Number(i.balance), 0);

    // Update any pending promise for this customer if settled >= 95%
    const pendingPromises = await tx.promiseToPay.findMany({
      where: {
        orgId: input.orgId,
        customerId: input.customerId,
        status: 'pending',
      },
      orderBy: { createdAt: 'desc' },
    });

    for (const prom of pendingPromises) {
      const promisedAmt = Number(prom.amount);
      if (remainingCustomerBalance <= 0 || input.amount >= promisedAmt * 0.95) {
        await tx.promiseToPay.update({
          where: { id: prom.id },
          data: { status: 'kept', evaluatedAt: new Date() },
        });
      }
    }

    await tx.activityLog.create({
      data: {
        orgId: input.orgId,
        actorUserId: input.enteredById ?? null,
        actorRole: input.viaLink ? 'system_webhook' : 'staff',
        action: 'payment.recorded',
        objectType: 'payment',
        objectId: payment.id,
        metadata: {
          amount: input.amount,
          mode: input.mode,
          viaLink: Boolean(input.viaLink),
          allocatedCount: allocatedInvoices.length,
          remainingCustomerBalance,
        },
      },
    });

    // Large payment owner escalation alert (>= 1,00,000 default)
    const org = await tx.organization.findUnique({
      where: { id: input.orgId },
      select: { settings: true },
    });
    const threshold = Number(
      ((org?.settings as Record<string, unknown> | null)?.largePaymentAlertAmount as number | undefined) ??
        100_000
    );
    if (input.amount >= threshold) {
      await tx.taskAlert.create({
        data: {
          orgId: input.orgId,
          customerId: input.customerId,
          type: 'escalation_owner',
          status: 'open',
          note: `Large payment received: ${formatINR(input.amount)} (${input.mode.toUpperCase()})`,
          payload: { paymentId: payment.id, amount: input.amount },
        },
      });
    }

    return {
      paymentId: payment.id,
      allocatedInvoices,
      remainingCustomerBalance,
    };
  });

  // Best-effort WhatsApp Thank-You template for consented customers
  let thankYouSent = false;
  if (input.mode !== 'credit_note') {
    thankYouSent = await trySendPaymentThankYou({
      orgId: input.orgId,
      customerId: input.customerId,
      paidAmount: input.amount,
      reference:
        input.reference ||
        txResult.allocatedInvoices.map((a) => a.invoiceNumber).join(', ') ||
        'On Account',
      remainingBalance: txResult.remainingCustomerBalance,
    });
  }

  return {
    ...txResult,
    thankYouSent,
  };
}

async function trySendPaymentThankYou(params: {
  orgId: string;
  customerId: string;
  paidAmount: number;
  reference: string;
  remainingBalance: number;
}): Promise<boolean> {
  const prisma = getPrisma();
  const [org, customer, secret] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: params.orgId },
      select: { name: true, phoneNumberId: true },
    }),
    prisma.customer.findUnique({
      where: { id: params.customerId },
      select: { name: true, normalizedPhone: true, language: true, consentStatus: true, optOut: true },
    }),
    prisma.organizationSecret.findUnique({
      where: { orgId: params.orgId },
      select: { metaAccessTokenEnc: true },
    }),
  ]);

  if (
    !org?.phoneNumberId ||
    !customer?.normalizedPhone ||
    customer.consentStatus !== 'consented' ||
    customer.optOut
  ) {
    return false;
  }

  const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
  const token =
    secret?.metaAccessTokenEnc && encKey
      ? decryptSecret(secret.metaAccessTokenEnc, encKey)
      : process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;
  if (!token) return false;

  const lang = customer.language === 'ta' ? 'ta' : 'en';
  try {
    const sent = await defaultWhatsAppChannel.sendTemplate({
      phoneNumberId: org.phoneNumberId,
      accessToken: token,
      to: customer.normalizedPhone,
      templateName: 'boldlabs_payment_received_thanks',
      languageCode: lang,
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: customer.name },
            { type: 'text', text: org.name },
            { type: 'text', text: formatINR(params.paidAmount, false) },
            { type: 'text', text: params.reference.slice(0, 60) },
            { type: 'text', text: formatINR(params.remainingBalance, false) },
          ],
        },
      ],
    });

    await prisma.message.create({
      data: {
        orgId: params.orgId,
        customerId: params.customerId,
        direction: 'outbound',
        templateName: 'boldlabs_payment_received_thanks',
        body: `Payment thank-you: Rs. ${formatINR(params.paidAmount, false)}`,
        status: 'sent',
        providerId: sent.providerMessageId,
        sentAt: new Date(),
      },
    });
    return true;
  } catch (err) {
    console.error('[PaymentThankYou] Send failed:', err);
    return false;
  }
}

/**
 * Verifies Razorpay HMAC-SHA256 webhook signature cleanly.
 */
export function verifyRazorpaySignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(signatureHeader, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}
