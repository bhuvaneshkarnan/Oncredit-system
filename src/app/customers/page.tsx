import { CustomersClient } from '@/components/CustomersClient';

export default function CustomersPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">Customers &amp; Consent Status</h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Role-scoped customer ledger with outstanding balances, dispute flags, and 1-tap DPDP/Meta opt-in
          capture.
        </p>
      </div>
      <CustomersClient />
    </div>
  );
}
