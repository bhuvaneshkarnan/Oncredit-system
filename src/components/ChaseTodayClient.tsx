'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, CheckCircle2, Loader2, MessageSquarePlus, Phone } from 'lucide-react';
import type { ChaseTodayItem } from '@/lib/collections/chase-service';
import { formatINR } from '@/lib/format';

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

export function ChaseTodayClient() {
  const [data, setData] = useState<ChasePayload | null>(null);
  const [area, setArea] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);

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
      if (res.status === 401 || res.status === 403) {
        setNeedsLogin(true);
        return;
      }
      if (res.ok) {
        setNeedsLogin(false);
        setData(await res.json());
      }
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

  if (needsLogin) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold">Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Sign in as a Salesman, Accountant, or Owner to view today&apos;s ranked call &amp; visit list.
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
    <div className="space-y-4">
      {/* Filters & Freshness */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-1.5 text-xs"
          >
            <option value="">All Areas</option>
            {data?.areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          {data?.role !== 'salesman' && (
            <select
              value={salesmanId}
              onChange={(e) => setSalesmanId(e.target.value)}
              className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-1.5 text-xs"
            >
              <option value="">All Salesmen</option>
              {data?.salesmen.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="font-mono-num text-xs text-[var(--muted-ink)]">
          {data?.freshness.lastImportAt
            ? `Data as of ${data.freshness.lastImportAt.slice(0, 10)}`
            : 'No import yet'}
          {data?.freshness.isStale && (
            <span className="ml-2 rounded bg-[var(--overdue-amber-soft)] px-2 py-0.5 font-semibold text-[var(--overdue-amber)]">
              Stale
            </span>
          )}
        </div>
      </div>

      {banner && (
        <div className="rounded-lg bg-[var(--settled-emerald-soft)] p-3 text-xs font-semibold text-[var(--settled-emerald)]">
          {banner}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
          <Loader2 className="h-4 w-4 animate-spin" />
          Ranking today&apos;s priorities...
        </div>
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center text-xs text-[var(--muted-ink)]">
          No open dues match these filters.
        </div>
      ) : (
        <div className="space-y-3">
          {data!.items.map((item, idx) => (
            <div
              key={item.customerId}
              className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num rounded bg-[var(--deep-ink)] px-2 py-0.5 text-[11px] font-bold text-white">
                      #{idx + 1}
                    </span>
                    <Link
                      href={`/customers/${item.customerId}`}
                      className="text-sm font-bold text-[var(--deep-ink)] hover:underline"
                    >
                      {item.name}
                    </Link>
                    {item.brokenPromiseCount > 0 && (
                      <span className="rounded bg-red-50 px-2 py-0.5 text-[10px] font-bold text-[var(--broken-crimson)]">
                        {item.brokenPromiseCount} Broken Promise
                      </span>
                    )}
                    {item.disputeFlag && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-[var(--overdue-amber)]">
                        In Dispute
                      </span>
                    )}
                    {item.consentStatus === 'unknown' && (
                      <span className="rounded bg-[var(--overdue-amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--overdue-amber)]">
                        Needs Consent
                      </span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted-ink)]">
                    <span>{item.salesmanName ?? 'Unassigned'}{item.area ? ` · ${item.area}` : ''}</span>
                    <span>
                      Last reminder: {item.lastReminderAt ? item.lastReminderAt.slice(0, 10) : 'Never'}
                    </span>
                    {item.lastPromise && (
                      <span>
                        Last promise: {item.lastPromise.promisedDate} ({formatINR(item.lastPromise.amount)} ·{' '}
                        {item.lastPromise.status})
                      </span>
                    )}
                  </div>

                  {item.openTasks.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.openTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => resolveTask(t.id)}
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-[var(--overdue-amber-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--overdue-amber)]"
                          title="Click to mark resolved"
                        >
                          {t.type.replace('_', ' ')}: {t.note?.slice(0, 45) ?? 'Open'} (Resolve)
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="text-left sm:text-right">
                  <div className="font-mono-num text-lg font-bold text-[var(--deep-ink)]">
                    {formatINR(item.balance)}
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-[var(--overdue-amber)]">
                    {item.maxDaysLate > 0 ? `${item.maxDaysLate} days late` : 'Due soon'}
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--ledger-border)] pt-3 text-xs">
                {(item.normalizedPhone || item.phone) && (
                  <a
                    href={`tel:${item.normalizedPhone ? `+${item.normalizedPhone}` : item.phone}`}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--deep-ink)] px-2.5 py-1.5 font-semibold text-white"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    Call
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActivePromiseId(activePromiseId === item.customerId ? null : item.customerId);
                    setPromiseAmt(String(item.balance));
                    setPromiseDate(new Date().toISOString().slice(0, 10));
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ledger-border)] px-2.5 py-1.5 font-medium hover:bg-[var(--ledger-paper)]"
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  Log Promise
                </button>
                <button
                  type="button"
                  onClick={() => setActiveNoteId(activeNoteId === item.customerId ? null : item.customerId)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ledger-border)] px-2.5 py-1.5 font-medium hover:bg-[var(--ledger-paper)]"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  Add Note
                </button>
                <Link
                  href={`/customers/${item.customerId}`}
                  className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1.5 font-medium hover:bg-[var(--ledger-paper)]"
                >
                  Mark Paid / Ledger
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => markDispute(item.customerId, !item.disputeFlag)}
                  className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1.5 font-medium hover:bg-[var(--ledger-paper)]"
                >
                  {item.disputeFlag ? 'Clear Dispute' : 'Dispute'}
                </button>
                {item.consentStatus === 'unknown' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => markConsent(item.customerId)}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--settled-emerald)] px-2.5 py-1.5 font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Consent Given
                  </button>
                )}
              </div>

              {activePromiseId === item.customerId && (
                <form
                  onSubmit={(e) => submitPromise(e, item.customerId)}
                  className="mt-3 grid gap-2 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3 sm:grid-cols-4"
                >
                  <input
                    type="date"
                    required
                    value={promiseDate}
                    onChange={(e) => setPromiseDate(e.target.value)}
                    className="rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1.5 text-xs font-mono-num"
                  />
                  <input
                    type="number"
                    min="1"
                    required
                    value={promiseAmt}
                    onChange={(e) => setPromiseAmt(e.target.value)}
                    placeholder="Promised Rs."
                    className="rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1.5 text-xs font-mono-num"
                  />
                  <input
                    type="text"
                    value={promiseNote}
                    onChange={(e) => setPromiseNote(e.target.value)}
                    placeholder="Visit / call note"
                    className="rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded bg-[var(--settled-emerald)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save Promise
                  </button>
                </form>
              )}

              {activeNoteId === item.customerId && (
                <form
                  onSubmit={(e) => submitNote(e, item.customerId)}
                  className="mt-3 flex gap-2 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3"
                >
                  <input
                    type="text"
                    required
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Visited shop, owner out of town till Friday..."
                    className="flex-1 rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded bg-[var(--deep-ink)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save Note
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
