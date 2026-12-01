import { ChaseTodayClient } from '@/components/ChaseTodayClient';

export default function ChaseTodayPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">Who to Chase Today</h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Priority ranked list (balance × days late + broken promises) with 1-tap call, promise logging, and
          consent collection.
        </p>
      </div>
      <ChaseTodayClient />
    </div>
  );
}
