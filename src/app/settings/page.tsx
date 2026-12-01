import { SettingsClient } from '@/components/SettingsClient';

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">Settings &amp; Staff Users</h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Configure quiet hours, stale-data guardrails, UPI/Razorpay credentials, and Accountant/Salesman access.
        </p>
      </div>
      <SettingsClient />
    </div>
  );
}
