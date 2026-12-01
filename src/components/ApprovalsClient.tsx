'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PauseCircle,
  PlayCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { formatINR } from '@/lib/format';

interface BatchItemRow {
  id: string;
  customerId: string;
  invoiceIds: string[];
  computedBalance: number;
  tone: 'friendly' | 'firm';
  excluded: boolean;
  excludeReason: string | null;
  dispatchStatus: string;
  customer: {
    id: string;
    name: string;
    normalizedPhone: string | null;
    area: string | null;
    language: string;
  };
}

interface BatchData {
  id: string;
  sendDate: string;
  status: string;
  approvedAt: string | null;
  approvedBy?: { name: string } | null;
  items: BatchItemRow[];
}

interface BatchesApiPayload {
  org: {
    id: string;
    name: string;
    paused: boolean;
    approvalModeEnabled: boolean;
    whatsappNumber: string | null;
  } | null;
  freshness: {
    isStale: boolean;
    lastImportAt: string | null;
    daysSinceImport: number | null;
    staleLimitDays: number;
  };
  baseline: {
    takenAt: string;
    totalOverdue: number;
    overdueCustomers: number;
    avgDaysLate: number;
  } | null;
  batches: BatchData[];
}

export function ApprovalsClient() {
  const [data, setData] = useState<BatchesApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/batches');
      if (res.status === 401 || res.status === 403) {
        setNeedsLogin(true);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Failed to load batches');
      } else {
        setNeedsLogin(false);
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const buildTomorrow = async () => {
    setBusy(true);
    setBanner(null);
    setError(null);
    try {
      const res = await fetch('/api/batches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || json.skippedReason === 'stale_data') {
        setError(
          json.skippedReason === 'stale_data'
            ? `Stale-data guard active: import an up-to-date Excel/CSV (older than ${data?.freshness.staleLimitDays ?? 7} days).`
            : json.error ?? 'Unable to build batch'
        );
      } else {
        setBanner(`Built send list for ${json.sendDate}: ${json.itemCount} consented customer(s).`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = async (batchId: string, itemId: string, excluded: boolean) => {
    const res = await fetch(`/api/batches/${batchId}/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded }),
    });
    if (res.ok) await load();
  };

  const approveBatch = async (batchId: string) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/batches/${batchId}/approve`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Approval failed');
      else {
        setBanner('Batch approved. Reminders will dispatch during IST quiet hours (09:30–19:30).');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const dispatchNow = async (batchId: string) => {
    setBusy(true);
    setBanner(null);
    setError(null);
    try {
      const res = await fetch(`/api/batches/${batchId}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bypassQuietHours: false }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        setError(`Dispatch stopped: ${json.reason ?? json.error ?? 'Not eligible'}`);
      } else {
        setBanner(`Dispatched ${json.sent} reminder(s), skipped ${json.skipped}, failed ${json.failed}.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async () => {
    if (!data?.org) return;
    setBusy(true);
    try {
      const res = await fetch('/api/org/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: !data.org.paused }),
      });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  const sendTestReminder = async () => {
    setBusy(true);
    setBanner(null);
    setError(null);
    try {
      const res = await fetch('/api/reminders/test', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Test send failed');
      else setBanner(`Sent preview test reminder to owner WhatsApp (+${json.to}).`);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading approval batches...
      </div>
    );
  }

  if (needsLogin) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold">Owner / Accountant Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Sign in to review tomorrow&apos;s reminder list, untick customers, and approve sending.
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
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                data?.freshness.isStale
                  ? 'bg-[var(--overdue-amber-soft)] text-[var(--overdue-amber)]'
                  : 'bg-[var(--settled-emerald-soft)] text-[var(--settled-emerald)]'
              }`}
            >
              {data?.freshness.isStale ? 'Stale Data — Reminders Paused' : 'Data Fresh'}
            </span>
            {data?.org?.paused && (
              <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--broken-crimson)]">
                Account Paused
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted-ink)]">
            {data?.freshness.lastImportAt
              ? `Data as of ${data.freshness.lastImportAt.slice(0, 10)} (${data.freshness.daysSinceImport}d old · limit ${data.freshness.staleLimitDays}d)`
              : 'No outstanding import uploaded yet.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={sendTestReminder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ledger-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--ledger-paper)]"
          >
            <Send className="h-3.5 w-3.5" />
            Test Reminder to Me
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={togglePause}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
              data?.org?.paused
                ? 'border-[var(--settled-emerald)] text-[var(--settled-emerald)]'
                : 'border-amber-300 text-[var(--overdue-amber)]'
            }`}
          >
            {data?.org?.paused ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}
            {data?.org?.paused ? 'Resume Reminders' : 'Pause All'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={buildTomorrow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--deep-ink)] px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Build Send List
          </button>
        </div>
      </div>

      {data?.baseline && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
            <div className="text-xs text-[var(--muted-ink)]">Day-1 Baseline Overdue</div>
            <div className="mt-1 font-mono-num text-lg font-bold">{formatINR(data.baseline.totalOverdue)}</div>
          </div>
          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
            <div className="text-xs text-[var(--muted-ink)]">Overdue Customers (Go-Live)</div>
            <div className="mt-1 font-mono-num text-lg font-bold">{data.baseline.overdueCustomers}</div>
          </div>
          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
            <div className="text-xs text-[var(--muted-ink)]">Weighted Avg Days Late (Day 1)</div>
            <div className="mt-1 font-mono-num text-lg font-bold">{data.baseline.avgDaysLate} days</div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-[var(--overdue-amber-soft)] p-4 text-xs text-[var(--overdue-amber)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {banner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-[var(--settled-emerald-soft)] p-4 text-xs font-semibold text-[var(--settled-emerald)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {banner}
        </div>
      )}

      {/* Batches */}
      {(data?.batches.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center text-xs text-[var(--muted-ink)]">
          No reminder batches queued yet. Import customers, collect consent, and click <strong>Build Send List</strong>.
        </div>
      ) : (
        data!.batches.map((batch) => {
          const activeItems = batch.items.filter((i) => !i.excluded);
          const totalAmt = activeItems.reduce((s, i) => s + i.computedBalance, 0);

          return (
            <div
              key={batch.id}
              className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-mono-num text-sm font-bold text-[var(--deep-ink)]">
                      Batch {batch.sendDate}
                    </h2>
                    <span className="rounded-full bg-[var(--ledger-paper)] px-2.5 py-0.5 text-[11px] font-semibold uppercase">
                      {batch.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted-ink)]">
                    {activeItems.length} of {batch.items.length} customer(s) included · Total{' '}
                    <span className="font-mono-num font-semibold text-[var(--deep-ink)]">
                      {formatINR(totalAmt)}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {batch.status === 'pending_approval' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => approveBatch(batch.id)}
                      className="rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Approve Batch
                    </button>
                  )}
                  {batch.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => dispatchNow(batch.id)}
                      className="rounded-lg bg-[var(--deep-ink)] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Dispatch Approved (IST Quiet Hours)
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                      <th className="py-2 pr-3">Include</th>
                      <th className="py-2 pr-4">Customer</th>
                      <th className="py-2 pr-4">Tone</th>
                      <th className="py-2 pr-4">Invoices</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ledger-border)]">
                    {batch.items.map((item) => (
                      <tr key={item.id} className={item.excluded ? 'opacity-50' : ''}>
                        <td className="py-2 pr-3">
                          <input
                            type="checkbox"
                            disabled={batch.status === 'sent'}
                            checked={!item.excluded}
                            onChange={(e) => toggleItem(batch.id, item.id, !e.target.checked)}
                            className="accent-[var(--settled-emerald)]"
                          />
                        </td>
                        <td className="py-2 pr-4 font-medium">
                          <Link href={`/customers/${item.customer.id}`} className="hover:underline">
                            {item.customer.name}
                          </Link>
                          <div className="font-mono-num text-[10px] text-[var(--muted-ink)]">
                            {item.customer.normalizedPhone ?? '—'} · {item.customer.language.toUpperCase()}
                          </div>
                        </td>
                        <td className="py-2 pr-4 capitalize">{item.tone}</td>
                        <td className="py-2 pr-4 font-mono-num">{item.invoiceIds.length} bill(s)</td>
                        <td className="py-2 pr-4 uppercase">{item.dispatchStatus}</td>
                        <td className="py-2 text-right font-mono-num font-semibold">
                          {formatINR(item.computedBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
