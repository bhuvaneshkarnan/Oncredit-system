'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Copy, Loader2, Printer, QrCode } from 'lucide-react';
import { formatINR } from '@/lib/format';

interface QrData {
  orgName: string;
  whatsappNumber: string | null;
  waLink: string | null;
  qrSvg: string | null;
  unmatchedLeads: Array<{
    id: string;
    normalizedPhone: string;
    profileName: string | null;
    createdAt: string;
  }>;
}

interface UnconsentedCustomer {
  id: string;
  name: string;
  normalizedPhone: string | null;
  area: string | null;
  salesmanName: string | null;
  totalBalance: number;
  maxDaysLate: number;
}

export function ConsentCenterClient() {
  const [qrData, setQrData] = useState<QrData | null>(null);
  const [getConsentList, setGetConsentList] = useState<UnconsentedCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [qrRes, listRes] = await Promise.all([
        fetch('/api/consent/qr'),
        fetch('/api/customers?unconsentedOnly=true'),
      ]);

      if (qrRes.status === 401 || qrRes.status === 403) {
        setNeedsLogin(true);
        return;
      }

      if (qrRes.ok) {
        setQrData(await qrRes.json());
      }
      if (listRes.ok) {
        const listJson = await listRes.json();
        setGetConsentList(listJson.customers ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleMarkConsent = async (customerId: string) => {
    setBusyId(customerId);
    try {
      const res = await fetch(`/api/customers/${customerId}/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'consented',
          source: 'salesman_tap',
          note: 'Collected via Get Consent visit/call workflow',
        }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Consent QR &amp; Get Consent list...
      </div>
    );
  }

  if (needsLogin) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold">Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Sign in to print your business Consent QR standee and collect retailer opt-ins.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white"
        >
          Go to Login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Printable Bilingual DPDP Consent Standee */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[var(--settled-emerald)]" />
            <h2 className="text-base font-bold text-[var(--deep-ink)]">
              Printable Bilingual WhatsApp Consent QR Standee
            </h2>
          </div>
          <div className="flex gap-2">
            {qrData?.waLink && (
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(qrData.waLink!);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ledger-border)] px-3 py-1.5 text-xs font-medium"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copied Link' : 'Copy Opt-In Link'}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--deep-ink)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Standee
            </button>
          </div>
        </div>

        <div className="mt-4 grid items-center gap-6 rounded-xl border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-6 md:grid-cols-[240px_1fr]">
          <div className="flex flex-col items-center justify-center rounded-lg bg-white p-4 shadow-sm">
            {qrData?.qrSvg ? (
              <div
                className="[&>svg]:h-48 [&>svg]:w-48"
                dangerouslySetInnerHTML={{ __html: qrData.qrSvg }}
              />
            ) : (
              <p className="text-center text-xs text-[var(--overdue-amber)]">
                Connect your WhatsApp number first to generate QR.
              </p>
            )}
            <span className="mt-2 font-mono-num text-[11px] font-semibold text-[var(--deep-ink)]">
              {qrData?.whatsappNumber ?? 'WhatsApp Pending'}
            </span>
          </div>

          <div className="space-y-3 text-xs leading-relaxed">
            <div className="text-base font-bold text-[var(--deep-ink)]">{qrData?.orgName}</div>
            <div className="rounded-lg bg-white p-3">
              <strong className="text-[var(--settled-emerald)]">English Notice (DPDP Consent):</strong>{' '}
              Scan &amp; send <strong>YES</strong> to receive invoice reminders, UPI payment links, and account
              statements from <strong>{qrData?.orgName}</strong> on WhatsApp. We only use your name, phone, and
              invoice details for billing reconciliation. Reply <strong>STOP</strong> anytime to withdraw consent.
            </div>
            <div className="rounded-lg bg-white p-3">
              <strong className="text-[var(--settled-emerald)]">தமிழ் அறிவிப்பு (ஒப்புதல்):</strong>{' '}
              <strong>{qrData?.orgName}</strong> நிறுவனத்திடமிருந்து WhatsApp மூலம் பில் நினைவூட்டல்கள், UPI
              கட்டண இணைப்புகள் மற்றும் கணக்கு அறிக்கைகளைப் பெற QR குறியீட்டை ஸ்கேன் செய்து{' '}
              <strong>YES</strong> என அனுப்பவும். எப்போது வேண்டுமானாலும் <strong>STOP</strong> என அனுப்பி
              நிறுத்தலாம்.
            </div>
            {qrData?.waLink && (
              <div className="font-mono-num text-[11px] text-[var(--muted-ink)] break-all">
                Direct Link: {qrData.waLink}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 'Get Consent' Prioritized List */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6 print:hidden">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--deep-ink)]">
              &lsquo;Get Consent&rsquo; List (Sorted by Balance)
            </h2>
            <p className="text-xs text-[var(--muted-ink)]">
              Ask: &ldquo;May we send payment reminders and statements to this number on WhatsApp?&rdquo; then tap
              Consent Given.
            </p>
          </div>
          <span className="font-mono-num rounded-full bg-[var(--overdue-amber-soft)] px-3 py-1 text-xs font-bold text-[var(--overdue-amber)]">
            {getConsentList.length} pending
          </span>
        </div>

        {getConsentList.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-[var(--settled-emerald-soft)] p-4 text-xs font-semibold text-[var(--settled-emerald)]">
            <CheckCircle2 className="h-4 w-4" />
            All active customers have consent recorded!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Phone</th>
                  <th className="py-2 pr-4">Salesman</th>
                  <th className="py-2 pr-4 text-right">Balance</th>
                  <th className="py-2 text-right">One-Tap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ledger-border)]">
                {getConsentList.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-semibold">
                      <Link href={`/customers/${c.id}`} className="hover:underline">
                        {c.name}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4 font-mono-num">{c.normalizedPhone ?? '—'}</td>
                    <td className="py-2.5 pr-4 text-[var(--muted-ink)]">{c.salesmanName ?? 'Unassigned'}</td>
                    <td className="py-2.5 pr-4 text-right font-mono-num font-bold">
                      {formatINR(c.totalBalance)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleMarkConsent(c.id)}
                        className="rounded-md bg-[var(--settled-emerald)] px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        {busyId === c.id ? 'Saving...' : 'Consent Given'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unmatched QR Opt-ins */}
      {(qrData?.unmatchedLeads.length ?? 0) > 0 && (
        <div className="rounded-xl border border-amber-200 bg-[var(--overdue-amber-soft)] p-5 print:hidden">
          <h3 className="text-sm font-bold text-[var(--overdue-amber)]">
            Unmatched QR Opt-ins ({qrData!.unmatchedLeads.length})
          </h3>
          <p className="mt-0.5 text-xs text-[var(--muted-ink)]">
            These phone numbers scanned your Consent QR and sent YES, but did not match an imported customer.
          </p>
          <ul className="mt-3 space-y-1.5 text-xs">
            {qrData!.unmatchedLeads.map((lead) => (
              <li key={lead.id} className="font-mono-num">
                +{lead.normalizedPhone} {lead.profileName ? `(${lead.profileName})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
