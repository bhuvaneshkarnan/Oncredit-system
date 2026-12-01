import QRCode from 'qrcode';
import { formatINR } from '@/lib/format';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function PublicPaymentPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  if (!isDatabaseConfigured()) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6 text-center text-sm">
        Payment service is not configured yet.
      </div>
    );
  }

  const prisma = getPrisma();
  const link = await prisma.paymentShortLink.findUnique({
    where: { code },
    include: {
      organization: { select: { name: true, upiId: true, ownerPhone: true } },
      customer: { select: { name: true } },
    },
  });

  if (!link) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h1 className="text-lg font-bold text-[var(--deep-ink)]">Payment Link Not Found</h1>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          This payment link may have expired or been replaced by a newer reminder.
        </p>
      </div>
    );
  }

  await prisma.paymentShortLink.update({
    where: { code },
    data: { clickedAt: link.clickedAt ?? new Date() },
  });

  const invoices = link.invoiceIds.length
    ? await prisma.invoice.findMany({
        where: { id: { in: link.invoiceIds } },
        select: { number: true, balance: true, dueDate: true },
        orderBy: { dueDate: 'asc' },
      })
    : [];

  const amount = Number(link.amount);
  const upiQrSvg = link.upiIntentFallback
    ? await QRCode.toString(link.upiIntentFallback, {
        type: 'svg',
        margin: 2,
        width: 210,
        color: { dark: '#14211D', light: '#FFFFFF' },
      })
    : null;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--settled-emerald)]">
          Invoice Payment · {link.organization.name}
        </p>
        <h1 className="mt-1 text-xl font-bold text-[var(--deep-ink)]">{link.customer.name}</h1>

        <div className="mt-4 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-4 text-center">
          <div className="text-xs text-[var(--muted-ink)]">Amount Payable</div>
          <div className="mt-1 font-mono-num text-3xl font-bold text-[var(--deep-ink)]">
            {formatINR(amount)}
          </div>
        </div>

        {invoices.length > 0 && (
          <div className="mt-4 space-y-1.5 border-t border-[var(--ledger-border)] pt-3 text-xs">
            {invoices.map((inv) => (
              <div key={inv.number} className="flex justify-between">
                <span className="font-mono-num text-[var(--muted-ink)]">{inv.number}</span>
                <span className="font-mono-num font-semibold">{formatINR(Number(inv.balance))}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 space-y-3">
          {link.razorpayShortUrl && (
            <a
              href={link.razorpayShortUrl}
              className="block w-full rounded-lg bg-[var(--settled-emerald)] px-4 py-3 text-center text-sm font-semibold text-white hover:opacity-95"
            >
              Pay Securely via Razorpay / UPI
            </a>
          )}

          {link.upiIntentFallback && (
            <>
              <a
                href={link.upiIntentFallback}
                className="block w-full rounded-lg border border-[var(--deep-ink)] bg-[var(--deep-ink)] px-4 py-3 text-center text-sm font-semibold text-white"
              >
                Open UPI App (GPay / PhonePe / Paytm)
              </a>

              {upiQrSvg && (
                <div className="flex flex-col items-center rounded-lg border border-[var(--ledger-border)] bg-white p-4">
                  <div className="[&>svg]:h-44 [&>svg]:w-44" dangerouslySetInnerHTML={{ __html: upiQrSvg }} />
                  {link.organization.upiId && (
                    <span className="mt-2 font-mono-num text-xs text-[var(--muted-ink)]">
                      UPI ID: {link.organization.upiId}
                    </span>
                  )}
                </div>
              )}
            </>
          )}

          {!link.razorpayShortUrl && !link.upiIntentFallback && (
            <p className="rounded-lg bg-[var(--overdue-amber-soft)] p-3 text-xs text-[var(--overdue-amber)]">
              UPI/Razorpay details are not set for this distributor yet. Please contact {link.organization.name} at{' '}
              {link.organization.ownerPhone}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
