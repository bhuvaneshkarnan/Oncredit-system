'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CalendarCheck,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Phone,
} from 'lucide-react';
import type { ChaseTodayItem } from '@/lib/collections/chase-service';
import { formatINR, formatINRCompact } from '@/lib/format';

interface ChasePayload {
  role: string;
  freshness: {
    isStale: boolean;
    lastImportAt: string | null;
    daysSinceImport: number | null;
  };
  areas: string[];
  salesmen: Array<{ id: string; name: string }>;
  items: ChaseTodayItem[];
}

const SAMPLE_CHASE_PREVIEW: ChasePayload & { summaryCountOverride?: number; summaryTotalOverride?: number } = {
  role: 'salesman',
  freshness: {
    isStale: false,
    lastImportAt: '2026-12-03T07:00:00.000Z',
    daysSinceImport: 0,
  },
  areas: ['Madurai Central', 'Bypass Road', 'Anna Nagar'],
  salesmen: [],
  summaryCountOverride: 32,
  summaryTotalOverride: 480000,
  items: [
    {
      customerId: 'sample-murugan',
      name: 'Murugan Stores',
      phone: '+919876543210',
      normalizedPhone: '919876543210',
      area: 'Madurai Central',
      salesmanId: 's-1',
      salesmanName: 'Karthik',
      consentStatus: 'consented',
      disputeFlag: false,
      keyCustomer: true,
      balance: 45000,
      maxDaysLate: 28,
      openInvoicesCount: 3,
      lastReminderAt: '2026-12-01T04:15:00.000Z',
      lastPromise: null,
      brokenPromiseCount: 0,
      openTasks: [],
      priorityScore: 1260000,
    },
    {
      customerId: 'sample-kumar',
      name: 'Kumar Agencies',
      phone: '+919842111222',
      normalizedPhone: '919842111222',
      area: 'Bypass Road',
      salesmanId: 's-1',
      salesmanName: 'Karthik',
      consentStatus: 'consented',
      disputeFlag: false,
      keyCustomer: false,
      balance: 32000,
      maxDaysLate: 15,
      openInvoicesCount: 2,
      lastReminderAt: '2026-11-30T04:15:00.000Z',
      lastPromise: null,
      brokenPromiseCount: 0,
      openTasks: [],
      priorityScore: 480000,
    },
    {
      customerId: 'sample-lakshmi',
      name: 'Sri Lakshmi Traders',
      phone: '+919789000111',
      normalizedPhone: '919789000111',
      area: 'Anna Nagar',
      salesmanId: 's-1',
      salesmanName: 'Karthik',
      consentStatus: 'consented',
      disputeFlag: false,
      keyCustomer: false,
      balance: 18000,
      maxDaysLate: 10,
      openInvoicesCount: 1,
      lastReminderAt: '2026-11-29T04:15:00.000Z',
      lastPromise: null,
      brokenPromiseCount: 0,
      openTasks: [],
      priorityScore: 180000,
    },
  ],
};

export function ChaseTodayClient({ mode = 'full' }: { mode?: 'overview' | 'full' }) {
  const [data, setData] = useState<ChasePayload | null>(null);
  const [area, setArea] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [previewSample, setPreviewSample] = useState(false);

  // Quick promise / note drawer per customer
  const [activePromiseId, setActivePromiseId] = useState<string | null>(null);
  const [promiseDate, setPromiseDate] = useState('');
  const [promiseAmt, setPromiseAmt] = useState('');
  const [promiseNote, setPromiseNote] = useState('');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (area) qs.set('area', area);
      if (salesmanId) qs.set('salesmanId', salesmanId);

      const res = await fetch(`/api/chase-today?${qs.toString()}`);
      if (res.status === 401 || res.status === 403 || !res.ok) {
        setNeedsLogin(true);
        setPreviewSample(true);
        return;
      }
      setNeedsLogin(false);
      setPreviewSample(false);
      setData(await res.json());
    } catch {
      setNeedsLogin(true);
      setPreviewSample(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, salesmanId]);

  const submitPromise = async (e: React.FormEvent, customerId: string) => {
    e.preventDefault();
    if (previewSample) {
      setBanner('Sign in first to save live payment promises.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/promises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          promisedDate: promiseDate,
          amount: Number(promiseAmt) || 0,
          note: promiseNote.trim() || undefined,
        }),
      });
      if (res.ok) {
        setActivePromiseId(null);
        setPromiseNote('');
        setBanner('Promise logged.');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const submitNote = async (e: React.FormEvent, customerId: string) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (previewSample) {
      setBanner('Sign in first to save live follow-up notes.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/customers/${customerId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: noteText }),
      });
      if (res.ok) {
        setActiveNoteId(null);
        setNoteText('');
        setBanner('Visit/call note saved.');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const markDispute = async (customerId: string, disputeFlag: boolean) => {
    if (previewSample) return;
    setBusy(true);
    try {
      await fetch(`/api/customers/${customerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disputeFlag }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const markConsent = async (customerId: string) => {
    if (previewSample) return;
    setBusy(true);
    try {
      await fetch(`/api/customers/${customerId}/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'consented', source: 'salesman_tap' }),
      });
      setBanner('WhatsApp consent recorded.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const resolveTask = async (taskId: string) => {
    if (previewSample) return;
    setBusy(true);
    try {
      await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'resolved' }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const viewData = previewSample ? SAMPLE_CHASE_PREVIEW : data;

  const { assignedCount, totalOutstanding, visibleItems } = useMemo(() => {
    const items = viewData?.items ?? [];
    const count =
      previewSample && SAMPLE_CHASE_PREVIEW.summaryCountOverride
        ? SAMPLE_CHASE_PREVIEW.summaryCountOverride
        : items.length;
    const sum =
      previewSample && SAMPLE_CHASE_PREVIEW.summaryTotalOverride
        ? SAMPLE_CHASE_PREVIEW.summaryTotalOverride
        : items.reduce((acc, item) => acc + item.balance, 0);
    const displayed = mode === 'overview' ? items.slice(0, 6) : items;
    return { assignedCount: count, totalOutstanding: sum, visibleItems: displayed };
  }, [viewData, previewSample, mode]);

  if (loading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center gap-2 text-xs text-[#6b7280]">
        <Loader2 className="h-4 w-4 animate-spin text-[#118c7d]" />
        Loading today&apos;s follow-up priorities...
      </div>
    );
  }

  if ((needsLogin || !data) && !previewSample) {
    return (
      <div className="rounded-[14px] border border-[#eef0f4] bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-[#111827]">Sign In Required</h2>
        <p className="mt-1 text-xs text-[#6b7280]">
          Sign in as a Salesman, Accountant, or Owner to view today&apos;s ranked call &amp; visit list.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Link
            href="/login"
            className="inline-block rounded-lg bg-[#118c7d] px-4 py-2 text-xs font-semibold text-white"
          >
            Go to Login
          </Link>
          <button
            type="button"
            onClick={() => setPreviewSample(true)}
            className="rounded-lg border border-[#e5e7eb] bg-white px-4 py-2 text-xs font-medium text-[#374151]"
          >
            Show Sample Layout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111827] leading-tight">
              Chase Today
            </h1>
            {previewSample ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf5] px-2.5 py-0.5 text-[11px] font-medium text-[#065f46]">
                Sample Data ·{' '}
                <Link href="/login" className="font-semibold underline">
                  Sign In
                </Link>
                <button
                  type="button"
                  onClick={() => setPreviewSample(false)}
                  className="ml-0.5 text-[#047857] hover:text-[#111827]"
                >
                  ×
                </button>
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[13px] text-[#6b7280]">
            {viewData?.role === 'salesman'
              ? "Salesman dashboard · Today's assigned follow-ups"
              : 'Today’s priority follow-ups · Click Call, Log promise, or Note'}
            {!previewSample && viewData?.freshness.lastImportAt
              ? ` · Updated ${viewData.freshness.lastImportAt.slice(0, 10)}`
              : ''}
            {!previewSample && viewData?.freshness.isStale ? (
              <span className="ml-2 rounded bg-[#fef6e0] px-2 py-0.5 text-[11px] font-semibold text-[#b78103]">
                Stale Ledger
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'full' && !previewSample ? (
            <>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="rounded-lg border border-[#e5e7eb] bg-white px-3 py-1.5 text-xs font-medium text-[#374151]"
              >
                <option value="">All Areas</option>
                {viewData?.areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>

              {viewData?.role !== 'salesman' && (
                <select
                  value={salesmanId}
                  onChange={(e) => setSalesmanId(e.target.value)}
                  className="rounded-lg border border-[#e5e7eb] bg-white px-3 py-1.5 text-xs font-medium text-[#374151]"
                >
                  <option value="">All Salesmen</option>
                  {viewData?.salesmen.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : null}

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5e7eb] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#4b5563] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-[#f9fafb]"
          >
            <span>Financial Dashboard</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#6b7280]" />
          </Link>
        </div>
      </div>

      {/* 2 Summary KPI Tiles */}
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-[14px] border border-[#eef0f4] bg-[#f8f9fb] p-4 sm:p-5">
          <div className="text-[12.5px] font-medium text-[#6b7280]">Assigned customers</div>
          <div className="font-mono-num mt-1.5 text-[26px] sm:text-[30px] font-bold tracking-[-0.02em] text-[#111827]">
            {assignedCount}
          </div>
        </div>

        <div
          className="rounded-[14px] border border-[#eef0f4] bg-[#f8f9fb] p-4 sm:p-5"
          title={formatINR(totalOutstanding)}
        >
          <div className="text-[12.5px] font-medium text-[#6b7280]">Outstanding</div>
          <div className="font-mono-num mt-1.5 text-[26px] sm:text-[30px] font-bold tracking-[-0.02em] text-[#111827]">
            {formatINRCompact(totalOutstanding)}
          </div>
        </div>
      </div>

      {banner ? (
        <div className="flex items-center justify-between rounded-xl bg-[#e6f7f2] px-4 py-2.5 text-xs font-medium text-[#0e7c5b]">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold">
            ×
          </button>
        </div>
      ) : null}

      {/* Section Title */}
      <div className="flex items-center justify-between">
        <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#111827]">
          Customers to follow up
        </h2>
        {mode === 'overview' && (viewData?.items.length ?? 0) > visibleItems.length ? (
          <Link href="/chase-today" className="text-xs font-semibold text-[#118c7d] hover:underline">
            View all {viewData?.items.length} →
          </Link>
        ) : null}
      </div>

      {/* Follow-up Customer Cards */}
      {visibleItems.length === 0 ? (
        <div className="rounded-[14px] border border-[#eef0f4] bg-white p-8 text-center">
          <p className="text-sm font-medium text-[#374151]">No overdue follow-ups today</p>
          <p className="mt-1 text-xs text-[#6b7280]">
            Import your Tally or Busy customer ledger to prioritize daily calls automatically.
          </p>
          <Link
            href="/imports"
            className="mt-4 inline-flex rounded-lg bg-[#118c7d] px-4 py-2 text-xs font-semibold text-white"
          >
            Import ERP Ledger
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const phoneHref = item.normalizedPhone
              ? `tel:+${item.normalizedPhone}`
              : item.phone
                ? `tel:${item.phone}`
                : null;

            return (
              <div
                key={item.customerId}
                className="rounded-[14px] border border-[#eef0f4] bg-white p-4 sm:p-5 transition-colors hover:border-[#d5dae2]"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={previewSample ? '/login' : `/customers/${item.customerId}`}
                        className="text-[15.5px] font-semibold text-[#111827] hover:text-[#118c7d]"
                      >
                        {item.name}
                      </Link>
                      {item.brokenPromiseCount > 0 ? (
                        <span className="rounded-md bg-[#feeceb] px-2 py-0.5 text-[10.5px] font-semibold text-[#c93b2b]">
                          {item.brokenPromiseCount} Broken Promise
                        </span>
                      ) : null}
                      {item.disputeFlag ? (
                        <span className="rounded-md bg-[#fef6e0] px-2 py-0.5 text-[10.5px] font-semibold text-[#b78103]">
                          Dispute
                        </span>
                      ) : null}
                      {item.consentStatus === 'unknown' ? (
                        <span className="rounded-md bg-[#fdf0e4] px-2 py-0.5 text-[10.5px] font-semibold text-[#b45309]">
                          Needs Consent
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#6b7280]">
                      <span>{item.maxDaysLate > 0 ? `${item.maxDaysLate} days overdue` : 'Due soon'}</span>
                      {item.area ? <span>· {item.area}</span> : null}
                      {item.lastPromise ? (
                        <span>
                          · Promise {item.lastPromise.promisedDate} ({item.lastPromise.status})
                        </span>
                      ) : null}
                    </div>

                    {item.openTasks.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.openTasks.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => resolveTask(t.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#fef6e0] px-2 py-0.5 text-[11px] font-medium text-[#b78103]"
                            title="Click to resolve task"
                          >
                            {t.type.replace('_', ' ')}: {t.note?.slice(0, 40) ?? 'Open'} (Resolve)
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="font-mono-num shrink-0 text-[16px] sm:text-[17px] font-bold tracking-tight text-[#111827]">
                    {formatINR(item.balance)}
                  </div>
                </div>

                {/* Action Pills matching uploaded layout */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {phoneHref ? (
                      <a
                        href={previewSample ? '/login' : phoneHref}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f7f2] px-3.5 py-1 text-[12px] font-semibold text-[#0e7c5b] transition-colors hover:bg-[#d1f0e6]"
                      >
                        <Phone className="h-3 w-3" />
                        Call
                      </a>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => {
                        setActiveNoteId(null);
                        setActivePromiseId(activePromiseId === item.customerId ? null : item.customerId);
                        setPromiseAmt(String(item.balance));
                        setPromiseDate(new Date().toISOString().slice(0, 10));
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#eef0fb] px-3.5 py-1 text-[12px] font-semibold text-[#3730a3] transition-colors hover:bg-[#dfe4f8]"
                    >
                      <CalendarCheck className="h-3 w-3" />
                      Log promise
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivePromiseId(null);
                        setActiveNoteId(activeNoteId === item.customerId ? null : item.customerId);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f5f7] px-3.5 py-1 text-[12px] font-semibold text-[#374151] transition-colors hover:bg-[#e5e7eb]"
                    >
                      <MessageSquarePlus className="h-3 w-3" />
                      Note
                    </button>
                  </div>

                  {!previewSample ? (
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#6b7280]">
                      <Link href={`/customers/${item.customerId}`} className="hover:text-[#111827] hover:underline">
                        Ledger ↗
                      </Link>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => markDispute(item.customerId, !item.disputeFlag)}
                        className="hover:text-[#111827] hover:underline"
                      >
                        {item.disputeFlag ? 'Clear Dispute' : 'Dispute'}
                      </button>
                      {item.consentStatus === 'unknown' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => markConsent(item.customerId)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#118c7d] px-2.5 py-0.5 text-[11px] font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Consent
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Inline Promise Drawer */}
                {activePromiseId === item.customerId ? (
                  <form
                    onSubmit={(e) => submitPromise(e, item.customerId)}
                    className="mt-3 grid gap-2 rounded-xl border border-[#eef0f4] bg-[#f9fafb] p-3 sm:grid-cols-4"
                  >
                    <input
                      type="date"
                      required
                      value={promiseDate}
                      onChange={(e) => setPromiseDate(e.target.value)}
                      className="rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs font-mono-num"
                    />
                    <input
                      type="number"
                      min="1"
                      required
                      value={promiseAmt}
                      onChange={(e) => setPromiseAmt(e.target.value)}
                      placeholder="Promised Rs."
                      className="rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs font-mono-num"
                    />
                    <input
                      type="text"
                      value={promiseNote}
                      onChange={(e) => setPromiseNote(e.target.value)}
                      placeholder="Visit / call note"
                      className="rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#118c7d] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Promise
                    </button>
                  </form>
                ) : null}

                {/* Inline Note Drawer */}
                {activeNoteId === item.customerId ? (
                  <form
                    onSubmit={(e) => submitNote(e, item.customerId)}
                    className="mt-3 flex gap-2 rounded-xl border border-[#eef0f4] bg-[#f9fafb] p-3"
                  >
                    <input
                      type="text"
                      required
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Visited shop, owner promised RTGS Friday..."
                      className="flex-1 rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#111827] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Note
                    </button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {previewSample ? (
        <p className="text-[12px] text-[#9ca3af]">
          Illustrative follow-up overview with sample data · Sign in to load your live distributor accounts.
        </p>
      ) : null}
    </div>
  );
}
