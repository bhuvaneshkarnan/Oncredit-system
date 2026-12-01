import { ApprovalsClient } from '@/components/ApprovalsClient';

export default function ApprovalsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">
          Approve Tomorrow&apos;s Reminders (14-Day Safety Mode)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Untick any customer before tapping Approve. Unapproved batches hold automatically, and stale imports
          pause retailer reminders.
        </p>
      </div>
      <ApprovalsClient />
    </div>
  );
}
