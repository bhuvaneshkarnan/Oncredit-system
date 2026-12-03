import { SettingsClient } from '@/components/SettingsClient';
import { SystemReadinessPanel } from '@/components/SystemReadinessPanel';

export const dynamic = 'force-dynamic';

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">Settings &amp; Staff Users</h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Configure quiet hours, stale-data guardrails, UPI/Razorpay credentials, staff access, and system
          readiness.
        </p>
      </div>
      <SettingsClient />
      <SystemReadinessPanel />
    </div>
  );
}
