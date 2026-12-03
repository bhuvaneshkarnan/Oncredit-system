'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  FileText,
  Flame,
  IndianRupee,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Phone,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';
import { ChaseTodayClient } from '@/components/ChaseTodayClient';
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
  dailyCollections?: Array<{ isoDate: string; label: string; amount: number }>;
  recentActivity?: Array<{
    id: string;
    customerId: string;
    title: string;
    subtitle: string;
    amount: number;
    kind: 'payment' | 'credit_note';
    dateIso: string;
  }>;
  partyLedgerRows?: Array<{
    customerId: string;
    name: string;
    phone?: string | null;
    status: 'Completed' | 'In progress' | 'Broken';
    daysLate: number;
    dateIso: string;
    amount: number;
  }>;
}

const SAMPLE_PREVIEW: DashboardPayload = {
  period: { from: '2026-11-01', to: '2026-12-01' },
  freshness: { isStale: false, lastImportAt: '2026-12-01T08:30:00.000Z', daysSinceImport: 0 },
  kpis: {
    totalOutstanding: 405430,
    totalOverdue: 16700,
    overdueCustomers: 12,
    avgDaysLate: 14,
    collectedInPeriod: 213400,
    collectedYesterday: 28500,
    paidWithin7Days: { amount: 155600, count: 14 },
    promisesDueTodayCount: 4,
    promisesDueTodayAmount: 42000,
    brokenPromisesThisWeekCount: 1,
  },
  baseline: {
    takenAt: '2026-11-10T04:00:00.000Z',
    totalOverdue: 224000,
    overdueCustomers: 19,
    avgDaysLate: 24,
  },
  ageingBuckets: [
    { bucket: '0-30', amount: 148000, customersCount: 16 },
    { bucket: '31-60', amount: 112000, customersCount: 9 },
    { bucket: '61-90', amount: 89000, customersCount: 6 },
    { bucket: '90+', amount: 56430, customersCount: 4 },
  ],
  top10Overdue: [
    { customerId: 'sample-1', name: 'Sri Murugan Agencies', overdueAmount: 96800, maxDaysLate: 18 },
    { customerId: 'sample-2', name: 'Kaveri Hardware Mart', overdueAmount: 53000, maxDaysLate: 9 },
    { customerId: 'sample-3', name: 'Meenakshi Traders', overdueAmount: 29000, maxDaysLate: 4 },
  ],
  salesmanScorecard: [
    {
      salesmanId: 's-1',
      name: 'Karthik Raja',
      customersAssigned: 24,
      amountOutstanding: 210400,
      amountCollected: 142000,
      promisesKeptPct: 86,
    },
    {
      salesmanId: 's-2',
      name: 'Senthil Kumar',
      customersAssigned: 18,
      amountOutstanding: 195030,
      amountCollected: 71400,
      promisesKeptPct: 74,
    },
  ],
  messaging: {
    deliveredCount: 184,
    utilityCostInr: 21.16,
    marketingCostInr: 0,
    totalCostInr: 21.16,
  },
  dailyCollections: [
    { isoDate: '2026-11-25', label: '25 Nov', amount: 24500 },
    { isoDate: '2026-11-26', label: '26 Nov', amount: 34200 },
    { isoDate: '2026-11-27', label: '27 Nov', amount: 44100 },
    { isoDate: '2026-11-28', label: '28 Nov', amount: 19200 },
    { isoDate: '2026-11-29', label: '29 Nov', amount: 26800 },
    { isoDate: '2026-11-30', label: '30 Nov', amount: 39400 },
    { isoDate: '2026-12-01', label: '01 Dec', amount: 31800 },
  ],
  recentActivity: [
    {
      id: 'ra-1',
      customerId: 'sample-1',
      title: 'Credit Note Adj.',
      subtitle: 'Tally import INV-402',
      amount: 10000,
      kind: 'credit_note',
      dateIso: '2026-12-01',
    },
    {
      id: 'ra-2',
      customerId: 'sample-2',
      title: 'Kaveri Stores Return',
      subtitle: 'Credit settlement',
      amount: 20000,
      kind: 'credit_note',
      dateIso: '2026-12-01',
    },
    {
      id: 'ra-3',
      customerId: 'sample-3',
      title: 'Meenakshi Traders',
      subtitle: 'UPI Payment Received',
      amount: 30000,
      kind: 'payment',
      dateIso: '2026-11-30',
    },
    {
      id: 'ra-4',
      customerId: 'sample-4',
      title: 'Annai Distributors',
      subtitle: 'Payment Link Received',
      amount: 10000,
      kind: 'payment',
      dateIso: '2026-11-30',
    },
    {
      id: 'ra-5',
      customerId: 'sample-5',
      title: 'Freight Credit Adj.',
      subtitle: 'Madurai Route #4',
      amount: 7000,
      kind: 'credit_note',
      dateIso: '2026-11-29',
    },
    {
      id: 'ra-6',
      customerId: 'sample-6',
      title: 'Balaji Supermart',
      subtitle: 'NEFT Payment Received',
      amount: 20000,
      kind: 'payment',
      dateIso: '2026-11-28',
    },
  ],
  partyLedgerRows: [
    {
      customerId: 'sample-1',
      name: 'Sri Murugan Agencies',
      phone: '+919876543210',
      status: 'In progress',
      daysLate: 18,
      dateIso: '2026-12-01',
      amount: 96800,
    },
    {
      customerId: 'sample-2',
      name: 'Kaveri Hardware Mart',
      phone: '+919842111222',
      status: 'Completed',
      daysLate: 9,
      dateIso: '2026-11-29',
      amount: 53000,
    },
    {
      customerId: 'sample-3',
      name: 'Meenakshi Traders',
      phone: '+919789000111',
      status: 'Completed',
      daysLate: 4,
      dateIso: '2026-11-27',
      amount: 29000,
    },
  ],
};

function formatCompactAxis(val: number): string {
  if (val <= 0) return '0K';
  if (val >= 100_000) return `${Math.round(val / 1000)}K`;
  if (val >= 1000) return `${Math.round(val / 1000)}K`;
  return String(Math.round(val));
}

function formatReadableDate(iso: string): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

const AVATAR_TONES = [
  'bg-[#eef0fb] text-[#3730a3]',
  'bg-[#e6f7f2] text-[#118c7d]',
  'bg-[#fdf0e4] text-[#b45309]',
  'bg-[#fce7f3] text-[#9d174d]',
];

const RECENT_ICON_TILES = [
  { bg: 'bg-[#f4f5f7]', icon: CreditCard },
  { bg: 'bg-[#fdf2ed]', icon: ShoppingBag },
  { bg: 'bg-[#eef3fb]', icon: Smartphone },
  { bg: 'bg-[#edf6f1]', icon: IndianRupee },
  { bg: 'bg-[#fdf5e6]', icon: FileText },
  { bg: 'bg-[#ebf4f6]', icon: CheckCircle2 },
];

export function DashboardClient() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [salesmanView, setSalesmanView] = useState(false);
  const [previewSample, setPreviewSample] = useState(false);

  const [chartMode, setChartMode] = useState<'7d' | 'ageing'>('7d');
  const [activeBarIdx, setActiveBarIdx] = useState<number>(3);
  const [tableTab, setTableTab] = useState<'newest' | 'oldest' | 'chase' | 'team'>('newest');
  const [showDateFilter, setShowDateFilter] = useState(false);

  const load = async (f?: string, t?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
      const res = await fetch(`/api/dashboard?${qs.toString()}`);
      if (res.status === 403) {
        setSalesmanView(true);
        return;
      }
      if (res.status === 401 || !res.ok) {
        setNeedsLogin(true);
        setPreviewSample(true);
        return;
      }
      const json = (await res.json()) as DashboardPayload;
      setSalesmanView(false);
      setNeedsLogin(false);
      setPreviewSample(false);
      setData(json);
      if (!f) setFrom(json.period.from);
      if (!t) setTo(json.period.to);
    } catch {
      setNeedsLogin(true);
      setPreviewSample(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const viewData = previewSample ? SAMPLE_PREVIEW : data;

  const chartBars = useMemo(() => {
    if (!viewData) return [];
    if (chartMode === 'ageing') {
      return viewData.ageingBuckets.map((b) => ({
        label: `${b.bucket}d`,
        amount: b.amount,
        detail: `${b.customersCount} shops`,
      }));
    }
    return (viewData.dailyCollections ?? []).map((d) => ({
      label: d.label,
      amount: d.amount,
      detail: d.isoDate,
    }));
  }, [viewData, chartMode]);

  const maxChartAmount = useMemo(() => {
    const rawMax = Math.max(...chartBars.map((b) => b.amount), 1000);
    // Round up cleanly for readable Y-axis ticks
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    return Math.ceil(rawMax / magnitude) * magnitude;
  }, [chartBars]);

  const sortedPartyRows = useMemo(() => {
    const rows = [...(viewData?.partyLedgerRows ?? [])];
    if (tableTab === 'oldest') {
      return rows.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
    }
    return rows.sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [viewData, tableTab]);

  if (salesmanView) {
    return <ChaseTodayClient mode="overview" />;
  }

  if (loading) {
    return (
      <div className="flex min-h-[340px] items-center justify-center gap-2 text-xs text-[#6b7280]">
        <Loader2 className="h-4 w-4 animate-spin text-[#118c7d]" />
        Loading dashboard metrics...
      </div>
    );
  }

  if ((needsLogin || !data) && !previewSample) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-[#111827]">Welcome back</h1>
            <p className="mt-0.5 text-[13px] text-[#6b7280]">Welcome to dashboard</p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#eef0f4] bg-[#f8f9fb] p-8 text-center">
          <h2 className="text-base font-semibold text-[#111827]">Sign in to view your live ledger</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6b7280]">
            Connect your distributor organization to inspect live outstanding ageing, daily collections, and
            WhatsApp ROI — or preview the exact dashboard layout with sample figures.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center rounded-lg bg-[#118c7d] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              Sign In / Create Org
            </Link>
            <button
              type="button"
              onClick={() => setPreviewSample(true)}
              className="inline-flex items-center rounded-lg border border-[#e5e7eb] bg-white px-4 py-2 text-xs font-medium text-[#374151] hover:bg-[#f9fafb]"
            >
              Preview Dashboard Design
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!viewData) return null;

  const yTicks = [1, 0.8, 0.6, 0.4, 0.2, 0].map((ratio) => formatCompactAxis(maxChartAmount * ratio));
  const chartHeadlineTotal =
    chartMode === 'ageing'
      ? viewData.kpis.totalOutstanding
      : chartBars.reduce((sum, b) => sum + b.amount, 0);

  const baselineDeltaPct =
    viewData.baseline && viewData.baseline.totalOverdue > 0
      ? Math.round(
          ((viewData.kpis.totalOverdue - viewData.baseline.totalOverdue) / viewData.baseline.totalOverdue) *
            100
        )
      : null;

  const collectedRatePct =
    viewData.kpis.totalOutstanding + viewData.kpis.collectedInPeriod > 0
      ? ((viewData.kpis.collectedInPeriod / (viewData.kpis.totalOutstanding + viewData.kpis.collectedInPeriod)) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-4">
      {/* Hero Welcome Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-bold tracking-[-0.02em] text-[#111827] leading-tight">
              Welcome back
            </h1>
            {previewSample ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf5] px-2.5 py-0.5 text-[11px] font-medium text-[#065f46]">
                Sample Preview ·{' '}
                <Link href="/login" className="font-semibold underline">
                  Sign In
                </Link>
                <button
                  type="button"
                  onClick={() => setPreviewSample(false)}
                  className="ml-1 text-[#047857] hover:text-[#111827]"
                >
                  ×
                </button>
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-[#6b7280]">
            <span>Welcome to dashboard</span>
            {!previewSample ? (
              <button
                type="button"
                onClick={() => setShowDateFilter((v) => !v)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                <Calendar className="h-3 w-3" strokeWidth={1.75} />
                <span>{viewData.period.from.slice(5)} – {viewData.period.to.slice(5)}</span>
              </button>
            ) : null}
          </div>
        </div>

        <a
          href={
            previewSample
              ? '/login'
              : `/api/reports/export?from=${encodeURIComponent(from || viewData.period.from)}&to=${encodeURIComponent(to || viewData.period.to)}`
          }
          className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] bg-white px-4 py-2 text-[12.5px] font-medium text-[#4b5563] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-[#f9fafb]"
        >
          <span>Download</span>
          <Download className="h-3.5 w-3.5 text-[#6b7280]" strokeWidth={1.8} />
        </a>
      </div>

      {/* Collapsible Date Filter Strip */}
      {showDateFilter && !previewSample ? (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-[#eef0f4] bg-[#f9fafb] px-4 py-2 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1 text-[#111827] tabular-nums"
          />
          <span className="text-[#6b7280]">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-1 text-[#111827] tabular-nums"
          />
          <button
            type="button"
            onClick={() => {
              void load(from, to);
              setShowDateFilter(false);
            }}
            className="rounded-lg bg-[#118c7d] px-3 py-1 font-semibold text-white"
          >
            Apply
          </button>
        </div>
      ) : null}

      {/* Top Row: 2x2 Pastel KPI Grid (7 cols) + Featured Emerald Bar Chart Card (5 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left 4 Pastel Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
          {/* Card 1: Peach - Outstanding Balance */}
          <div className="flex min-h-[120px] flex-col justify-between rounded-[14px] bg-[#fdf0e4] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[#4b5563]">Balance</span>
              <Link
                href="/customers"
                aria-label="Inspect customers"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-transform hover:scale-105"
              >
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.9} />
              </Link>
            </div>
            <div>
              <div className="font-mono-num text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111827]">
                {formatINR(viewData.kpis.totalOutstanding)}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6b7280]">
                <span className="font-semibold text-[#10b981]">{viewData.kpis.overdueCustomers} shops</span>{' '}
                open across ledger
              </div>
            </div>
          </div>

          {/* Card 2: Lavender - Earnings / Collected */}
          <div className="flex min-h-[120px] flex-col justify-between rounded-[14px] bg-[#eef0fb] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[#4b5563]">Collections</span>
              <Link
                href="/chase-today"
                aria-label="Open chase list"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-transform hover:scale-105"
              >
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.9} />
              </Link>
            </div>
            <div>
              <div className="font-mono-num text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111827]">
                {formatINR(viewData.kpis.collectedInPeriod)}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6b7280]">
                <span className="font-semibold text-[#10b981]">+{collectedRatePct}%</span> recovered ·{' '}
                {formatINR(viewData.kpis.collectedYesterday)} y&apos;day
              </div>
            </div>
          </div>

          {/* Card 3: Ice Mint - 7-Day Reminder Recovery */}
          <div className="flex min-h-[120px] flex-col justify-between rounded-[14px] bg-[#ebf4f6] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[#4b5563]">7-Day ROI</span>
              <Link
                href="/approvals"
                aria-label="View WhatsApp batches"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-transform hover:scale-105"
              >
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.9} />
              </Link>
            </div>
            <div>
              <div className="font-mono-num text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111827]">
                {formatINR(viewData.kpis.paidWithin7Days.amount)}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6b7280]">
                <span className="font-semibold text-[#ef4444]">
                  {viewData.kpis.paidWithin7Days.count} paid
                </span>{' '}
                in 7d · Msg {formatINR(viewData.messaging.totalCostInr)}
              </div>
            </div>
          </div>

          {/* Card 4: Pale Sage - Overdue */}
          <div className="flex min-h-[120px] flex-col justify-between rounded-[14px] bg-[#eef6ea] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[#4b5563]">Overdue</span>
              <Link
                href="/customers"
                aria-label="Inspect overdue shops"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-transform hover:scale-105"
              >
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.9} />
              </Link>
            </div>
            <div>
              <div className="font-mono-num text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#111827]">
                {formatINR(viewData.kpis.totalOverdue)}
              </div>
              <div className="mt-1 text-[11.5px] text-[#6b7280]">
                <span className="font-semibold text-[#ef4444]">
                  {baselineDeltaPct !== null
                    ? `${baselineDeltaPct > 0 ? '+' : ''}${baselineDeltaPct}%`
                    : `${viewData.kpis.avgDaysLate}d late`}
                </span>{' '}
                {baselineDeltaPct !== null
                  ? 'vs Go-Live baseline'
                  : `${viewData.kpis.promisesDueTodayCount} due today`}
              </div>
            </div>
          </div>
        </div>

        {/* Right Featured Jewel Emerald Chart Card */}
        <div className="flex min-h-[254px] flex-col justify-between rounded-[14px] bg-[#118c7d] p-4 sm:p-5 text-white lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13.5px] font-medium text-white/95">
                {chartMode === 'ageing' ? 'Ageing Spread' : 'Collections'}
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="font-mono-num text-[20px] font-bold tracking-[-0.02em] text-white">
                  {formatINR(chartHeadlineTotal)}
                </span>
                <span className="rounded-md bg-white/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#d1fae5]">
                  {chartMode === 'ageing'
                    ? `${viewData.kpis.avgDaysLate}d avg`
                    : `+${collectedRatePct}%`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setChartMode((m) => (m === '7d' ? 'ageing' : '7d'))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/25 px-2.5 py-1.5 text-[11.5px] font-medium text-white transition-colors hover:bg-white/35"
            >
              <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{chartMode === '7d' ? '7 Days' : 'Ageing'}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-90" strokeWidth={1.9} />
            </button>
          </div>

          {/* Custom Cream + Hatched Column Chart matching the image */}
          <div className="mt-4 flex flex-1 items-end gap-2.5 pt-1">
            {/* Y-axis ticks */}
            <div className="flex h-[136px] flex-col justify-between pb-5 text-right text-[10.5px] font-medium text-white/80 tabular-nums">
              {yTicks.map((tick, idx) => (
                <span key={`${tick}-${idx}`} className="leading-none">
                  {tick}
                </span>
              ))}
            </div>

            {/* Bars */}
            <div
              className="grid flex-1 gap-2"
              style={{ gridTemplateColumns: `repeat(${chartBars.length || 7}, minmax(0, 1fr))` }}
            >
              {chartBars.map((bar, idx) => {
                const heightPct =
                  bar.amount > 0 ? Math.max(Math.round((bar.amount / maxChartAmount) * 100), 12) : 6;
                const isHighlight = idx === activeBarIdx % Math.max(chartBars.length, 1);

                return (
                  <button
                    key={bar.label}
                    type="button"
                    onClick={() => setActiveBarIdx(idx)}
                    onMouseEnter={() => setActiveBarIdx(idx)}
                    title={`${bar.label}: ${formatINR(bar.amount)} (${bar.detail})`}
                    className="group flex flex-col items-center focus:outline-none"
                  >
                    <div className="relative flex h-[116px] w-full items-end justify-center">
                      {isHighlight ? (
                        <div
                          className="bar-hatch flex w-full max-w-[30px] items-end rounded-t-[6px] transition-all duration-300"
                          style={{ height: `${Math.min(Math.max(heightPct + 34, 65), 100)}%` }}
                        >
                          <div
                            className="w-full rounded-t-[5px] bg-[#fdf3d3] transition-all duration-300"
                            style={{ height: `${Math.min(Math.max(heightPct, 28), 92)}%` }}
                          />
                        </div>
                      ) : (
                        <div
                          className="w-full max-w-[30px] rounded-t-[6px] bg-[#fdf3d3] transition-all duration-300 group-hover:bg-white"
                          style={{ height: `${heightPct}%` }}
                        />
                      )}
                    </div>
                    <span className="mt-2 truncate text-[10px] font-medium text-white/85">
                      {bar.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Left Recent Transactions (4 cols) + Right Stacked Cards (8 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        {/* Left Tall Card: Recent Transactions */}
        <div className="flex flex-col rounded-[14px] border border-[#eef0f4] bg-white p-4 sm:p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#111827]">
              Recent Transaction
            </h2>
            <Link
              href="/customers"
              aria-label="View all customer payments"
              className="rounded-lg p-1 text-[#6b7280] transition-colors hover:bg-[#f7f8fa] hover:text-[#111827]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-3 flex-1 space-y-2.5">
            {(viewData.recentActivity ?? []).length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center rounded-xl bg-[#f9fafb] p-5 text-center">
                <p className="text-xs font-medium text-[#374151]">No recent collections yet</p>
                <p className="mt-1 text-[11px] text-[#9ca3af]">
                  Import your Tally/Busy receivables or log a payment to populate this feed.
                </p>
                <Link
                  href="/imports"
                  className="mt-3 rounded-lg bg-[#118c7d] px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  Import Ledger
                </Link>
              </div>
            ) : (
              (viewData.recentActivity ?? []).slice(0, 6).map((item, idx) => {
                const tile = RECENT_ICON_TILES[idx % RECENT_ICON_TILES.length];
                const Icon = tile.icon;
                const isCreditNote = item.kind === 'credit_note';

                return (
                  <Link
                    key={item.id}
                    href={previewSample ? '/login' : `/customers/${item.customerId}`}
                    className="group flex items-center justify-between gap-2.5 rounded-xl py-0.5 transition-colors hover:bg-[#f9fafb]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile.bg} text-[#1f2937]`}
                      >
                        <Icon className="h-[16px] w-[16px]" strokeWidth={1.7} />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#111827] group-hover:text-[#118c7d]">
                          {item.title}
                        </div>
                        <div className="truncate text-[11px] text-[#9ca3af]">{item.subtitle}</div>
                      </div>
                    </div>

                    <div
                      className={`font-mono-num shrink-0 text-[12.5px] font-semibold ${
                        isCreditNote ? 'text-[#ef4444]' : 'text-[#10b981]'
                      }`}
                    >
                      {isCreditNote ? '-' : '+'}
                      {formatINR(item.amount)}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Right Stacked Column */}
        <div className="flex flex-col gap-4 lg:col-span-8">
          {/* Top Right Card: 5 Pastel Breakdown Tiles */}
          <div className="rounded-[14px] border border-[#eef0f4] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#111827]">
                Ageing &amp; Spend
              </h2>
              <Link
                href="/approvals"
                aria-label="Inspect reminder costs and batches"
                className="rounded-lg p-1 text-[#6b7280] transition-colors hover:bg-[#f7f8fa] hover:text-[#111827]"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                {
                  label: '0-30 Days',
                  value: formatINR(viewData.ageingBuckets[0]?.amount ?? 0),
                  bg: 'bg-[#eef0fb]',
                  icon: Clock,
                },
                {
                  label: '31-60 Days',
                  value: formatINR(viewData.ageingBuckets[1]?.amount ?? 0),
                  bg: 'bg-[#f4f5f7]',
                  icon: CalendarDays,
                },
                {
                  label: '61-90 Days',
                  value: formatINR(viewData.ageingBuckets[2]?.amount ?? 0),
                  bg: 'bg-[#edf0fc]',
                  icon: AlertCircle,
                },
                {
                  label: '90+ Days',
                  value: formatINR(viewData.ageingBuckets[3]?.amount ?? 0),
                  bg: 'bg-[#fdf3dc]',
                  icon: Flame,
                },
                {
                  label: 'Msg Cost',
                  value: formatINR(viewData.messaging.totalCostInr),
                  bg: 'bg-[#f1effb]',
                  icon: MessageSquare,
                },
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <div
                    key={tile.label}
                    className={`flex min-h-[92px] flex-col justify-between rounded-xl ${tile.bg} p-3`}
                  >
                    <div className="flex h-6.5 w-6.5 items-center justify-center rounded-lg bg-white text-[#374151] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </div>
                    <div className="mt-2">
                      <div className="text-[11px] font-medium text-[#4b5563]">{tile.label}</div>
                      <div className="font-mono-num mt-0.5 text-[13px] font-bold text-[#111827]">
                        {tile.value}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Right Card: Transactions / Chase / Salesman Table */}
          <div className="flex flex-1 flex-col rounded-[14px] border border-[#eef0f4] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#111827]">
                {tableTab === 'team'
                  ? 'Salesman Scorecard'
                  : tableTab === 'chase'
                    ? 'Customers to follow up'
                    : 'Transactions'}
              </h2>

              <div className="flex items-center gap-1.5">
                {(['newest', 'oldest', 'chase', 'team'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTableTab(tab)}
                    className={`rounded-full px-3.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                      tableTab === tab
                        ? 'bg-[#111827] font-semibold text-white'
                        : 'text-[#6b7280] hover:bg-[#f7f8fa] hover:text-[#111827]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {tableTab === 'chase' ? (
              <div className="mt-3 space-y-2">
                {sortedPartyRows.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#9ca3af]">No overdue customers to chase.</p>
                ) : (
                  sortedPartyRows.slice(0, 3).map((row) => (
                    <div
                      key={row.customerId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eef0f4] px-3.5 py-2.5"
                    >
                      <div>
                        <Link
                          href={previewSample ? '/login' : `/customers/${row.customerId}`}
                          className="text-[13px] font-semibold text-[#111827] hover:text-[#118c7d]"
                        >
                          {row.name}
                        </Link>
                        <div className="text-[11px] text-[#6b7280]">{row.daysLate} days overdue</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[13px] font-bold text-[#111827]">
                          {formatINR(row.amount)}
                        </span>
                        {row.phone ? (
                          <a
                            href={previewSample ? '/login' : `tel:${row.phone}`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#e6f7f2] px-2.5 py-1 text-[11px] font-semibold text-[#0e7c5b]"
                          >
                            <Phone className="h-3 w-3" />
                            Call
                          </a>
                        ) : null}
                        <Link
                          href="/chase-today"
                          className="rounded-full bg-[#eef0fb] px-2.5 py-1 text-[11px] font-semibold text-[#3730a3]"
                        >
                          Promise
                        </Link>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : tableTab === 'team' ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[11.5px] font-medium text-[#6b7280]">
                      <th className="pb-2 pr-4 font-medium">Staff</th>
                      <th className="pb-2 pr-4 font-medium">Promises Kept</th>
                      <th className="pb-2 pr-4 font-medium">Collected</th>
                      <th className="pb-2 text-right font-medium">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f4f6] text-[12.5px]">
                    {viewData.salesmanScorecard.map((s, idx) => (
                      <tr key={s.salesmanId}>
                        <td className="py-2.5 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10.5px] font-semibold ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                            >
                              {getInitials(s.name)}
                            </span>
                            <span className="font-medium text-[#111827]">{s.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex rounded-md bg-[#e6f7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#118c7d]">
                            {s.promisesKeptPct !== null ? `${s.promisesKeptPct}% kept` : `${s.customersAssigned} shops`}
                          </span>
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 font-semibold text-[#10b981]">
                          {formatINR(s.amountCollected)}
                        </td>
                        <td className="font-mono-num py-2.5 text-right font-bold text-[#111827]">
                          {formatINR(s.amountOutstanding)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                {sortedPartyRows.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#9ca3af]">No overdue customer balances.</p>
                ) : (
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[11.5px] font-medium text-[#6b7280]">
                        <th className="pb-2 pr-4 font-medium">Name</th>
                        <th className="pb-2 pr-4 font-medium">Status</th>
                        <th className="pb-2 pr-4 font-medium">Date</th>
                        <th className="pb-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f3f4f6] text-[12.5px]">
                      {sortedPartyRows.slice(0, 4).map((row, idx) => {
                        const badgeClass =
                          row.status === 'Completed'
                            ? 'bg-[#e6f7f2] text-[#118c7d]'
                            : row.status === 'Broken'
                              ? 'bg-[#feeceb] text-[#c93b2b]'
                              : 'bg-[#fef6e0] text-[#b78103]';

                        return (
                          <tr key={row.customerId} className="group transition-colors hover:bg-[#fafafa]">
                            <td className="py-2.5 pr-4">
                              <Link
                                href={previewSample ? '/login' : `/customers/${row.customerId}`}
                                className="flex items-center gap-2.5"
                              >
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10.5px] font-semibold ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                                >
                                  {getInitials(row.name)}
                                </span>
                                <span className="font-medium text-[#111827] group-hover:text-[#118c7d]">
                                  {row.name}
                                </span>
                              </Link>
                            </td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={`inline-flex rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                              >
                                {row.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-4 text-[#4b5563]">
                              {formatReadableDate(row.dateIso)}
                            </td>
                            <td className="font-mono-num py-2.5 text-right font-bold text-[#111827]">
                              {formatINR(row.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
