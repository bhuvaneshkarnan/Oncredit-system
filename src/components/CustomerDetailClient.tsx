'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2, Phone } from 'lucide-react';
import { formatINR } from '@/lib/format';

interface CustomerDetail {
  id: string;
  name: string;
  phone: string | null;
  normalizedPhone: string | null;
  altPhone: string | null;
  area: string | null;
  language: 'en' | 'ta';
  creditDays: number;
  notes: string | null;
  optOut: boolean;
  disputeFlag: boolean;
  keyCustomer: boolean;
  consentStatus: 'unknown' | 'consented' | 'revoked';
  consentDate: string | null;
  consentSource: string | null;
  salesman?: { name: string; phone: string } | null;
  invoices: Array<{
    id: string;
    number: string;
    fiscalYear: string;
    date: string;
    dueDate: string;
    amount: number;
    paid: number;
    balance: number;
    status: string;
  }>;
  payments: Array<{
    id: string;
    amount: number;
    mode: string;
    reference: string | null;
    date: string;
    enteredBy?: { name: string } | null;
  }>;
  promises: Array<{
    id: string;
    promisedDate: string;
    amount: number;
    source: string;
    status: string;
    note: string | null;
  }>;
  messages: Array<{
    id: string;
    direction: string;
    templateName: string | null;
    body: string | null;
    status: string;
    costInr: number;
    createdAt: string;
  }>;
  consentLogs: Array<{
    id: string;
    status: string;
    source: string;
    note: string | null;
    createdAt: string;
    recordedBy?: { name: string } | null;
  }>;
}

export function CustomerDetailClient({ customerId }: { customerId: string }) {
  const [data, setData] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'upi' | 'cash' | 'cheque' | 'bank_transfer' | 'credit_note'>('upi');
  const [payRef, setPayRef] = useState('');
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Unable to load customer');
      } else {
        setData(json.customer);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const toggleFlag = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) await load();
    } finally {
      setSaving(false);
    }
  };

  const recordConsent = async (status: 'consented' | 'revoked') => {
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customerId}/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          source: status === 'consented' ? 'salesman_tap' : 'staff_revoked',
        }),
      });
      if (res.ok) await load();
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    setPayMsg(null);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          amount: amt,
          mode: payMode,
          reference: payRef.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPayMsg(`Error: ${json.error ?? 'Failed to record payment'}`);
      } else {
        setPayAmount('');
        setPayRef('');
        setPayMsg(
          `Recorded ${formatINR(amt)} (${payMode.toUpperCase()}). ${
            json.thankYouSent ? 'WhatsApp receipt sent.' : ''
          }`
        );
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const sendStatementWhatsApp = async () => {
    setSaving(true);
    setPayMsg(null);
    try {
      const res = await fetch(`/api/customers/${customerId}/statement/send`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) setPayMsg(`Error: ${json.error ?? 'Could not send statement'}`);
      else {
        setPayMsg('Statement PDF sent on WhatsApp.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const anonymizeCustomer = async () => {
    if (!window.confirm('Scrub all personal details for this customer under DPDP? Accounting amounts remain under "Deleted Customer".')) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customerId}/anonymize`, { method: 'POST' });
      if (res.ok) {
        setPayMsg('Customer personal details anonymized.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Customer 360...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-xs text-[var(--broken-crimson)]">
        {error ?? 'Customer not found'}
      </div>
    );
  }

  const totalOpen = data.invoices
    .filter((i) => i.status !== 'paid')
    .reduce((s, i) => s + i.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted-ink)] hover:text-[var(--deep-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customers
        </Link>
        {data.normalizedPhone && (
          <a
            href={`tel:+${data.normalizedPhone}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--deep-ink)] px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Phone className="h-3.5 w-3.5" />
            Call +{data.normalizedPhone}
          </a>
        )}
      </div>

      {/* Header Summary Card */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
          <div>
            <h1 className="text-xl font-bold text-[var(--deep-ink)]">{data.name}</h1>
            <p className="mt-1 font-mono-num text-xs text-[var(--muted-ink)]">
              WhatsApp: {data.normalizedPhone ?? data.phone ?? '—'} · Salesman: {data.salesman?.name ?? 'Unassigned'}
              {data.area ? ` · ${data.area}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                disabled={saving}
                onClick={() => toggleFlag({ disputeFlag: !data.disputeFlag })}
                className={`rounded-md border px-2.5 py-1 font-medium ${
                  data.disputeFlag
                    ? 'border-amber-400 bg-[var(--overdue-amber-soft)] text-[var(--overdue-amber)]'
                    : 'border-[var(--ledger-border)]'
                }`}
              >
                {data.disputeFlag ? 'In Dispute (Paused)' : 'Mark Dispute'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => toggleFlag({ keyCustomer: !data.keyCustomer })}
                className={`rounded-md border px-2.5 py-1 font-medium ${
                  data.keyCustomer
                    ? 'border-[var(--deep-ink)] bg-[var(--deep-ink)] text-white'
                    : 'border-[var(--ledger-border)]'
                }`}
              >
                {data.keyCustomer ? 'Key Customer' : 'Mark Key Customer'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => toggleFlag({ language: data.language === 'ta' ? 'en' : 'ta' })}
                className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1 font-medium"
              >
                Language: {data.language === 'ta' ? 'தமிழ் (TA)' : 'English (EN)'}
              </button>
              {data.consentStatus !== 'consented' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => recordConsent('consented')}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--settled-emerald)] px-2.5 py-1 font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Consent Given
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => recordConsent('revoked')}
                  className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-[var(--broken-crimson)]"
                >
                  Revoke / Opt Out
                </button>
              )}
              <a
                href={`/api/customers/${customerId}/statement`}
                className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1 font-medium hover:bg-[var(--ledger-paper)]"
              >
                Statement PDF
              </a>
              <button
                type="button"
                disabled={saving || data.consentStatus !== 'consented' || data.optOut}
                onClick={sendStatementWhatsApp}
                className="rounded-md border border-[var(--settled-emerald)] px-2.5 py-1 font-semibold text-[var(--settled-emerald)] disabled:opacity-40"
              >
                Send Statement WA
              </button>
              <a
                href={`/api/customers/${customerId}/dpdp-export`}
                className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1 font-medium hover:bg-[var(--ledger-paper)]"
              >
                DPDP Export
              </a>
              <button
                type="button"
                disabled={saving}
                onClick={anonymizeCustomer}
                className="rounded-md border border-red-200 px-2.5 py-1 font-medium text-[var(--broken-crimson)] hover:bg-red-50"
              >
                Anonymize PII
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-4 py-3 text-right">
            <div className="text-[11px] uppercase tracking-wide text-[var(--muted-ink)]">Open Balance</div>
            <div className="font-mono-num text-2xl font-bold text-[var(--deep-ink)]">{formatINR(totalOpen)}</div>
          </div>
        </div>
      </div>

      {/* Record Payment / Credit Note */}
      <form
        onSubmit={handleRecordPayment}
        className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--deep-ink)]">Record Payment / Credit Note</h2>
          {payMsg && <span className="text-xs font-medium text-[var(--settled-emerald)]">{payMsg}</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <input
            type="number"
            step="0.01"
            min="1"
            required
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder="Amount (Rs.)"
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-xs font-mono-num"
          />
          <select
            value={payMode}
            onChange={(e) => setPayMode(e.target.value as typeof payMode)}
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-xs"
          >
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank Transfer / NEFT</option>
            <option value="cheque">Cheque</option>
            <option value="credit_note">Credit Note / Return</option>
          </select>
          <input
            type="text"
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            placeholder="UTR / Cheque / Ref (optional)"
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            {saving ? 'Recording...' : 'Mark Paid (FIFO)'}
          </button>
        </div>
      </form>

      {/* Invoices */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
        <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">
          Invoices ({data.invoices.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                <th className="py-2 pr-4">Invoice</th>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Due Date</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4 text-right">Amount</th>
                <th className="py-2 pr-4 text-right">Paid</th>
                <th className="py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ledger-border)]">
              {data.invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2 pr-4 font-mono-num font-semibold">
                    {inv.number} <span className="text-[var(--muted-ink)]">({inv.fiscalYear})</span>
                  </td>
                  <td className="py-2 pr-4 font-mono-num">{inv.date.slice(0, 10)}</td>
                  <td className="py-2 pr-4 font-mono-num">{inv.dueDate.slice(0, 10)}</td>
                  <td className="py-2 pr-4 uppercase">{inv.status}</td>
                  <td className="py-2 pr-4 text-right font-mono-num">{formatINR(inv.amount)}</td>
                  <td className="py-2 pr-4 text-right font-mono-num">{formatINR(inv.paid)}</td>
                  <td className="py-2 text-right font-mono-num font-bold">{formatINR(inv.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Consent History & Messages Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">
            DPDP Consent History ({data.consentLogs.length})
          </h2>
          {data.consentLogs.length === 0 ? (
            <p className="text-xs text-[var(--muted-ink)]">No consent changes recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.consentLogs.map((log) => (
                <li key={log.id} className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3">
                  <div className="flex justify-between font-semibold">
                    <span className="uppercase">{log.status}</span>
                    <span className="font-mono-num text-[var(--muted-ink)]">{log.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <div className="mt-1 text-[var(--muted-ink)]">
                    Source: {log.source} {log.recordedBy ? `· By ${log.recordedBy.name}` : ''}
                  </div>
                  {log.note && <div className="mt-1 text-[var(--deep-ink)]">{log.note}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">
            Messages &amp; Promises ({data.messages.length} msgs · {data.promises.length} promises)
          </h2>
          {data.messages.length === 0 && data.promises.length === 0 ? (
            <p className="text-xs text-[var(--muted-ink)]">No WhatsApp messages or promises yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.promises.map((pr) => (
                <li key={pr.id} className="rounded-lg border border-amber-200 bg-[var(--overdue-amber-soft)] p-3">
                  <strong>Promise ({pr.status}):</strong> {formatINR(pr.amount)} on{' '}
                  <span className="font-mono-num">{pr.promisedDate.slice(0, 10)}</span> ({pr.source})
                </li>
              ))}
              {data.messages.map((m) => (
                <li key={m.id} className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3">
                  <div className="flex justify-between">
                    <span className="font-semibold uppercase">{m.direction} · {m.status}</span>
                    <span className="font-mono-num text-[var(--muted-ink)]">{m.createdAt.slice(0, 10)}</span>
                  </div>
                  <div className="mt-1 text-[var(--deep-ink)]">{m.body ?? m.templateName ?? '—'}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
