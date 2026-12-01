'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Loader2, TrendingDown } from 'lucide-react';
import { formatINR } from '@/lib/format';

interface DashboardPayload {
  period: { from: string; to: string };
  freshness: { isStale: boolean; lastImportAt: string | null; daysSinceImport: number | null };
  kpis: {
    totalOutstanding: number;
    totalOverdue: number;
    overdueCustomers: number;
    avgDaysLate: number;
    collectedInPeriod: number;
    collectedYesterday: number;
    paidWithin7Days: { amount: number; count: number };
    promisesDueTodayCount: number;
    promisesDueTodayAmount: number;
    brokenPromisesThisWeekCount: number;
  };
  baseline: {
    takenAt: string;
    totalOverdue: number;
    overdueCustomers: number;
    avgDaysLate: number;
  } | null;
  ageingBuckets: Array<{ bucket: string; amount: number; customersCount: number }>;
  top10Overdue: Array<{
    customerId: string;
    name: string;
    overdueAmount: number;
    maxDaysLate: number;
  }>;
  salesmanScorecard: Array<{
    salesmanId: string;
    name: string;
    customersAssigned: number;
    amountOutstanding: number;
    amountCollected: number;
    promisesKeptPct: number | null;
  }>;
  messaging: {
    deliveredCount: number;
    utilityCostInr: number;
    marketingCostInr: number;
    totalCostInr: number;
  };
}

export function DashboardClient() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);

  const load = async (f?: string, t?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
      const res = await fetch(`/api/dashboard?${qs.toString()}`);
      if (res.status === 401 || res.status === 403) {
        setNeedsLogin(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as DashboardPayload;
        setNeedsLogin(false);
        setData(json);
        if (!f) setFrom(json.period.from);
        if (!t) setTo(json.period.to);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
        <Loader2 className="h-4 w-4 animate-spin" />
        Computing ledger metrics...
      </div>
    );
  }

  if (needsLogin || !data) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold">Owner / Accountant Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Sign in to inspect ageing buckets, Day-1 baseline ROI, and salesman scorecards.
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

  const maxBucketAmount = Math.max(...data.ageingBuckets.map((b) => b.amount), 1);

  return (
    <div className="space-y-6">
      {/* Filters & Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-2.5 py-1.5 font-mono-num"
          />
          <span className="text-[var(--muted-ink)]">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-2.5 py-1.5 font-mono-num"
          />
          <button
            type="button"
            onClick={() => load(from, to)}
            className="rounded bg-[var(--deep-ink)] px-3 py-1.5 font-semibold text-white"
          >
            Apply
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono-num text-xs text-[var(--muted-ink)]">
            {data.freshness.lastImportAt
              ? `Data as of ${data.freshness.lastImportAt.slice(0, 10)}`
              : 'No import yet'}
          </span>
          <a
            href={`/api/reports/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-1.5 text-xs font-semibold text-[var(--deep-ink)] hover:bg-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </a>
        </div>
      </div>

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <div className="text-xs text-[var(--muted-ink)]">Total Outstanding</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--deep-ink)]">
            {formatINR(data.kpis.totalOutstanding)}
          </div>
          <div className="mt-1 font-mono-num text-xs text-[var(--overdue-amber)]">
            Overdue: {formatINR(data.kpis.totalOverdue)} ({data.kpis.overdueCustomers} shops)
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <div className="text-xs text-[var(--muted-ink)]">Collected in Period</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--settled-emerald)]">
            {formatINR(data.kpis.collectedInPeriod)}
          </div>
          <div className="mt-1 font-mono-num text-xs text-[var(--muted-ink)]">
            Yesterday: {formatINR(data.kpis.collectedYesterday)}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <div className="text-xs text-[var(--muted-ink)]">Paid Within 7 Days of Reminder</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--settled-emerald)]">
            {formatINR(data.kpis.paidWithin7Days.amount)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--muted-ink)]">
            {data.kpis.paidWithin7Days.count} payment(s) · Msg cost {formatINR(data.messaging.totalCostInr)}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <div className="text-xs text-[var(--muted-ink)]">Promises &amp; Escalations</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--deep-ink)]">
            {data.kpis.promisesDueTodayCount} due today
          </div>
          <div className="mt-1 font-mono-num text-xs text-[var(--broken-crimson)]">
            Broken this week: {data.kpis.brokenPromisesThisWeekCount}
          </div>
        </div>
      </div>

      {/* Baseline vs Now (Proof of ROI) */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--deep-ink)]">
          <TrendingDown className="h-4 w-4 text-[var(--settled-emerald)]" />
          Day-1 Baseline vs. Today
        </div>
        {data.baseline ? (
          <div className="grid gap-4 sm:grid-cols-3 text-xs">
            <div className="rounded-lg bg-[var(--ledger-paper)] p-3">
              <div className="text-[var(--muted-ink)]">Overdue Amount</div>
              <div className="mt-1 font-mono-num font-bold">
                Now {formatINR(data.kpis.totalOverdue)} <span className="text-[var(--muted-ink)]">vs Go-Live</span>{' '}
                {formatINR(data.baseline.totalOverdue)}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ledger-paper)] p-3">
              <div className="text-[var(--muted-ink)]">Overdue Customers</div>
              <div className="mt-1 font-mono-num font-bold">
                Now {data.kpis.overdueCustomers} <span className="text-[var(--muted-ink)]">vs Go-Live</span>{' '}
                {data.baseline.overdueCustomers}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ledger-paper)] p-3">
              <div className="text-[var(--muted-ink)]">Balance-Weighted Avg Days Late</div>
              <div className="mt-1 font-mono-num font-bold">
                Now {data.kpis.avgDaysLate}d <span className="text-[var(--muted-ink)]">vs Go-Live</span>{' '}
                {data.baseline.avgDaysLate}d
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--muted-ink)]">
            Baseline snapshot is captured automatically when the first approved WhatsApp batch goes live.
          </p>
        )}
      </div>

      {/* Ageing & Top 10 Overdue */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">Ageing Buckets</h2>
          <div className="space-y-3 text-xs">
            {data.ageingBuckets.map((b) => (
              <div key={b.bucket}>
                <div className="mb-1 flex justify-between">
                  <span className="font-mono-num font-semibold">
                    {b.bucket} days ({b.customersCount} shops)
                  </span>
                  <span className="font-mono-num font-bold">{formatINR(b.amount)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--ledger-paper)]">
                  <div
                    className="h-full bg-[var(--settled-emerald)]"
                    style={{ width: `${Math.max((b.amount / maxBucketAmount) * 100, b.amount > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">Top 10 Overdue Customers</h2>
          {data.top10Overdue.length === 0 ? (
            <p className="text-xs text-[var(--muted-ink)]">No overdue customers.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                    <th className="py-1.5 pr-4">Customer</th>
                    <th className="py-1.5 pr-4">Days Late</th>
                    <th className="py-1.5 text-right">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ledger-border)]">
                  {data.top10Overdue.map((c) => (
                    <tr key={c.customerId}>
                      <td className="py-2 pr-4 font-medium">
                        <Link href={`/customers/${c.customerId}`} className="hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-4 font-mono-num text-[var(--overdue-amber)]">{c.maxDaysLate}d</td>
                      <td className="py-2 text-right font-mono-num font-bold">
                        {formatINR(c.overdueAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Salesman Scorecard */}
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
        <h2 className="mb-3 text-sm font-bold text-[var(--deep-ink)]">Salesman Accountability</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                <th className="py-2 pr-4">Staff</th>
                <th className="py-2 pr-4">Assigned</th>
                <th className="py-2 pr-4 text-right">Outstanding</th>
                <th className="py-2 pr-4 text-right">Collected</th>
                <th className="py-2 text-right">Promises Kept</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ledger-border)]">
              {data.salesmanScorecard.map((s) => (
                <tr key={s.salesmanId}>
                  <td className="py-2 pr-4 font-semibold">{s.name}</td>
                  <td className="py-2 pr-4 font-mono-num">{s.customersAssigned}</td>
                  <td className="py-2 pr-4 text-right font-mono-num">{formatINR(s.amountOutstanding)}</td>
                  <td className="py-2 pr-4 text-right font-mono-num text-[var(--settled-emerald)]">
                    {formatINR(s.amountCollected)}
                  </td>
                  <td className="py-2 text-right font-mono-num">
                    {s.promisesKeptPct !== null ? `${s.promisesKeptPct}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
