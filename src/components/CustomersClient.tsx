'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Search, ShieldCheck } from 'lucide-react';
import { formatINR } from '@/lib/format';

interface CustomerListItem {
  id: string;
  name: string;
  phone: string | null;
  normalizedPhone: string | null;
  area: string | null;
  language: string;
  salesmanName: string | null;
  optOut: boolean;
  disputeFlag: boolean;
  keyCustomer: boolean;
  consentStatus: 'unknown' | 'consented' | 'revoked';
  openInvoiceCount: number;
  totalBalance: number;
  overdueBalance: number;
  maxDaysLate: number;
}

export function CustomersClient() {
  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [consentFilter, setConsentFilter] = useState<'all' | 'unknown' | 'consented' | 'revoked'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkNote, setBulkNote] = useState('Order form / invoice terms consent');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const loadCustomers = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (consentFilter !== 'all') qs.set('consentStatus', consentFilter);

      const res = await fetch(`/api/customers?${qs.toString()}`);
      if (res.status === 401 || res.status === 403) {
        setNeedsLogin(true);
        setCustomers([]);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Failed to load customers');
      } else {
        setNeedsLogin(false);
        setRole(json.role ?? null);
        setCustomers(json.customers ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCustomers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consentFilter]);

  const markConsentGiven = async (customerId: string) => {
    setBusyId(customerId);
    try {
      const res = await fetch(`/api/customers/${customerId}/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'consented',
          source: 'salesman_tap',
          note: 'Verbal confirmation: retailer agreed to WhatsApp payment reminders & statements',
        }),
      });
      if (res.ok) {
        await loadCustomers();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkConfirm = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch('/api/customers/bulk-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerIds: selectedIds,
          sourceNote: bulkNote,
        }),
      });
      if (res.ok) {
        setSelectedIds([]);
        await loadCustomers();
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (needsLogin) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold text-[var(--deep-ink)]">Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Sign in to view your distributor&apos;s customer balances and DPDP consent status.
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadCustomers();
          }}
          className="flex flex-1 items-center gap-2"
        >
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--muted-ink)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, area..."
              className="w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg border border-[var(--ledger-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--ledger-paper)]"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'unknown', 'consented', 'revoked'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setConsentFilter(status)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold capitalize ${
                consentFilter === status
                  ? 'bg-[var(--deep-ink)] text-white'
                  : 'bg-[var(--ledger-paper)] text-[var(--muted-ink)]'
              }`}
            >
              {status === 'unknown' ? 'Needs Consent' : status}
            </button>
          ))}
        </div>
      </div>

      {role === 'owner' && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-[var(--settled-emerald-soft)] p-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--settled-emerald)]" />
            <strong>{selectedIds.length} selected</strong>
            <input
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs"
              placeholder="Source note"
            />
          </div>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={handleBulkConfirm}
            className="rounded-lg bg-[var(--settled-emerald)] px-3 py-1.5 font-semibold text-white"
          >
            {bulkBusy ? 'Confirming...' : 'Owner Confirm Bulk Consent'}
          </button>
        </div>
      )}

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-[var(--broken-crimson)]">{error}</div>}

      <div className="overflow-hidden rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)]">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-xs text-[var(--muted-ink)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading customers...
          </div>
        ) : customers.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--muted-ink)]">
            No customers match this filter.{' '}
            <Link href="/imports" className="font-semibold text-[var(--settled-emerald)] underline">
              Import an outstanding Excel/CSV
            </Link>{' '}
            to populate your ledger.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ledger-border)] bg-[var(--ledger-paper)] text-[var(--muted-ink)]">
                  {role === 'owner' && <th className="p-3 w-8" />}
                  <th className="p-3">Customer</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3">Salesman / Area</th>
                  <th className="p-3">Consent</th>
                  <th className="p-3 text-right">Open Balance</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ledger-border)]">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--ledger-paper)]/60">
                    {role === 'owner' && (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(c.id)}
                          onChange={() => toggleSelect(c.id)}
                        />
                      </td>
                    )}
                    <td className="p-3">
                      <Link
                        href={`/customers/${c.id}`}
                        className="font-semibold text-[var(--deep-ink)] hover:underline"
                      >
                        {c.name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {c.disputeFlag && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--overdue-amber)]">
                            Dispute
                          </span>
                        )}
                        {c.keyCustomer && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            Key Account
                          </span>
                        )}
                        <span className="text-[10px] uppercase text-[var(--muted-ink)]">{c.language}</span>
                      </div>
                    </td>
                    <td className="p-3 font-mono-num">{c.normalizedPhone ?? c.phone ?? '—'}</td>
                    <td className="p-3 text-[var(--muted-ink)]">
                      {c.salesmanName ?? 'Unassigned'}
                      {c.area ? ` · ${c.area}` : ''}
                    </td>
                    <td className="p-3">
                      {c.consentStatus === 'consented' && !c.optOut ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--settled-emerald-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--settled-emerald)]">
                          <CheckCircle2 className="h-3 w-3" />
                          Consented
                        </span>
                      ) : c.consentStatus === 'revoked' || c.optOut ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[var(--broken-crimson)]">
                          Opt-out / Revoked
                        </span>
                      ) : (
                        <span className="rounded-full bg-[var(--overdue-amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--overdue-amber)]">
                          Unknown
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right font-mono-num">
                      <div className="font-bold text-[var(--deep-ink)]">{formatINR(c.totalBalance)}</div>
                      {c.maxDaysLate > 0 && (
                        <div className="text-[10px] text-[var(--overdue-amber)]">{c.maxDaysLate}d overdue</div>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {c.consentStatus === 'unknown' ? (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => markConsentGiven(c.id)}
                          className="rounded-md bg-[var(--settled-emerald)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95"
                        >
                          {busyId === c.id ? 'Saving...' : 'Consent Given'}
                        </button>
                      ) : (
                        <Link
                          href={`/customers/${c.id}`}
                          className="rounded-md border border-[var(--ledger-border)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--ledger-paper)]"
                        >
                          View 360
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
