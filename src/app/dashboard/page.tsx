import { DashboardClient } from '@/components/DashboardClient';

export default function DashboardPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">Owner Dashboard &amp; ROI</h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Outstanding ageing, Day-1 baseline comparison, payments within 7 days of reminders, and salesman
          accountability.
        </p>
      </div>
      <DashboardClient />
    </div>
  );
}
