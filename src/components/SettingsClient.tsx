'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Save, UserPlus } from 'lucide-react';

interface StaffRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: string;
  authUserId: string | null;
  active: boolean;
}

export function SettingsClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Business & Rules
  const [name, setName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [defaultLanguage, setDefaultLanguage] = useState<'en' | 'ta'>('en');
  const [quietHoursStart, setQuietHoursStart] = useState('09:30');
  const [quietHoursEnd, setQuietHoursEnd] = useState('19:30');
  const [blockSundays, setBlockSundays] = useState(true);
  const [blockedDatesRaw, setBlockedDatesRaw] = useState('');
  const [maxRemindersPerWeek, setMaxRemindersPerWeek] = useState(2);
  const [staleLimitDays, setStaleLimitDays] = useState(7);
  const [approvalModeEnabled, setApprovalModeEnabled] = useState(true);
  const [salesmanCanRecordPayment, setSalesmanCanRecordPayment] = useState(false);

  // Razorpay Keys
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = useState('');
  const [hasRzpSecret, setHasRzpSecret] = useState(false);

  // Staff Team
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<'accountant' | 'salesman'>('salesman');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [settingsRes, staffRes] = await Promise.all([
        fetch('/api/org/settings'),
        fetch('/api/org/staff'),
      ]);
      if (settingsRes.status === 401 || settingsRes.status === 403) {
        setNeedsLogin(true);
        return;
      }
      if (settingsRes.ok) {
        const sJson = await settingsRes.json();
        const org = sJson.organization;
        setName(org.name ?? '');
        setOwnerPhone(org.ownerPhone ?? '');
        setUpiId(org.upiId ?? '');
        setDefaultLanguage(org.defaultLanguage === 'ta' ? 'ta' : 'en');
        setQuietHoursStart(org.quietHoursStart ?? '09:30');
        setQuietHoursEnd(org.quietHoursEnd ?? '19:30');
        setBlockSundays(Boolean(org.blockSundays));
        setBlockedDatesRaw((org.blockedDates ?? []).join(', '));
        setMaxRemindersPerWeek(org.maxRemindersPerWeek ?? 2);
        setStaleLimitDays(org.staleLimitDays ?? 7);
        setApprovalModeEnabled(Boolean(org.approvalModeEnabled));
        setSalesmanCanRecordPayment(Boolean(org.settings?.salesmanCanRecordPayment));
        setRazorpayKeyId(sJson.secretsStatus?.razorpayKeyId ?? '');
        setHasRzpSecret(Boolean(sJson.secretsStatus?.hasRazorpayKeySecret));
      }
      if (staffRes.ok) {
        const stJson = await staffRes.json();
        setStaff(stJson.staff ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    setError(null);
    try {
      const blockedDates = blockedDatesRaw
        .split(',')
        .map((d) => d.trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

      const res = await fetch('/api/org/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          ownerPhone,
          upiId: upiId.trim() || null,
          defaultLanguage,
          quietHoursStart,
          quietHoursEnd,
          blockSundays,
          blockedDates,
          maxRemindersPerWeek: Number(maxRemindersPerWeek),
          staleLimitDays: Number(staleLimitDays),
          approvalModeEnabled,
          salesmanCanRecordPayment,
          ...(razorpayKeyId.trim() ? { razorpayKeyId: razorpayKeyId.trim() } : {}),
          ...(razorpayKeySecret.trim() ? { razorpayKeySecret: razorpayKeySecret.trim() } : {}),
          ...(razorpayWebhookSecret.trim()
            ? { razorpayWebhookSecret: razorpayWebhookSecret.trim() }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Failed to save settings');
      else {
        setRazorpayKeySecret('');
        setRazorpayWebhookSecret('');
        setBanner('Settings saved & secrets encrypted.');
        await loadAll();
      }
    } finally {
      setSaving(false);
    }
  };

  const addStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch('/api/org/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: staffName,
          phone: staffPhone,
          email: staffEmail,
          role: staffRole,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Failed to add staff');
      else {
        setStaffName('');
        setStaffPhone('');
        setStaffEmail('');
        setBanner(`Added ${staffRole}: ${json.member.name}. They can sign in via /login using this phone/email.`);
        await loadAll();
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-10 text-xs">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading settings...
      </div>
    );
  }

  if (needsLogin) {
    return (
      <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-8 text-center">
        <h2 className="text-base font-bold">Owner Sign In Required</h2>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Only the Distributor Owner can configure rules, payment keys, and staff users.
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
      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-[var(--broken-crimson)]">{error}</div>}
      {banner && (
        <div className="flex items-center gap-2 rounded-lg bg-[var(--settled-emerald-soft)] p-3 text-xs font-semibold text-[var(--settled-emerald)]">
          <CheckCircle2 className="h-4 w-4" />
          {banner}
        </div>
      )}

      <form
        onSubmit={saveSettings}
        className="space-y-5 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6"
      >
        <h2 className="text-base font-bold text-[var(--deep-ink)]">Business, Reminder Rules &amp; Payments</h2>

        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <div>
            <label className="block font-medium">Business Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Owner WhatsApp (for Daily Summary)</label>
            <input
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">Merchant UPI ID</label>
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@bank"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4 text-xs">
          <div>
            <label className="block font-medium">Quiet Start (IST)</label>
            <input
              type="time"
              value={quietHoursStart}
              onChange={(e) => setQuietHoursStart(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">Quiet End (IST)</label>
            <input
              type="time"
              value={quietHoursEnd}
              onChange={(e) => setQuietHoursEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">Max Reminders / Week</label>
            <input
              type="number"
              min={1}
              max={7}
              value={maxRemindersPerWeek}
              onChange={(e) => setMaxRemindersPerWeek(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">Stale-Data Limit (Days)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={staleLimitDays}
              onChange={(e) => setStaleLimitDays(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="block font-medium">Blocked Festival / Bandh Dates (YYYY-MM-DD, comma-separated)</label>
            <input
              value={blockedDatesRaw}
              onChange={(e) => setBlockedDatesRaw(e.target.value)}
              placeholder="2027-01-15, 2027-01-16"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">Default Language</label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as 'en' | 'ta')}
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
            >
              <option value="en">English (EN)</option>
              <option value="ta">தமிழ் (Tamil)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={approvalModeEnabled} onChange={(e) => setApprovalModeEnabled(e.target.checked)} />
            14-Day Approval Mode
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={blockSundays} onChange={(e) => setBlockSundays(e.target.checked)} />
            Block Sundays
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={salesmanCanRecordPayment}
              onChange={(e) => setSalesmanCanRecordPayment(e.target.checked)}
            />
            Allow Salesmen to Record Payments
          </label>
        </div>

        <div className="grid gap-4 border-t border-[var(--ledger-border)] pt-4 sm:grid-cols-3 text-xs">
          <div>
            <label className="block font-medium">Razorpay Key ID</label>
            <input
              value={razorpayKeyId}
              onChange={(e) => setRazorpayKeyId(e.target.value)}
              placeholder="rzp_live_..."
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium">
              Razorpay Key Secret {hasRzpSecret ? '(Stored Encrypted)' : ''}
            </label>
            <input
              type="password"
              value={razorpayKeySecret}
              onChange={(e) => setRazorpayKeySecret(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Razorpay Webhook Secret</label>
            <input
              type="password"
              value={razorpayWebhookSecret}
              onChange={(e) => setRazorpayWebhookSecret(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Staff Team */}
      <div className="space-y-4 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <h2 className="text-base font-bold text-[var(--deep-ink)]">Staff Users (Accountant &amp; Salesmen)</h2>
        <form onSubmit={addStaff} className="grid gap-3 sm:grid-cols-5 text-xs">
          <input
            required
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            placeholder="Name (e.g. Senthil)"
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
          />
          <input
            required
            value={staffPhone}
            onChange={(e) => setStaffPhone(e.target.value)}
            placeholder="Mobile (98765...)"
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 font-mono-num"
          />
          <input
            type="email"
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
            placeholder="Email (optional)"
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
          />
          <select
            value={staffRole}
            onChange={(e) => setStaffRole(e.target.value as 'accountant' | 'salesman')}
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2"
          >
            <option value="salesman">Salesman</option>
            <option value="accountant">Accountant</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--deep-ink)] px-3 py-2 font-semibold text-white"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Staff
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Phone</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2">Login Linked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ledger-border)]">
              {staff.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 pr-4 font-semibold">{m.name}</td>
                  <td className="py-2 pr-4 font-mono-num">{m.phone}</td>
                  <td className="py-2 pr-4 uppercase">{m.role}</td>
                  <td className="py-2">{m.authUserId ? 'Active' : 'Invited (Pending 1st login)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
