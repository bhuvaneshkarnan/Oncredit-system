import { ImportWizardClient } from '@/components/ImportWizardClient';

export default function ImportsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">
          ERP Outstanding Import Validator
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Upload a Tally, Busy, Marg, Vyapar, or generic CSV/XLSX export to preview validated balances,
          fiscal-year keys, and missing phone numbers before committing to the ledger.
        </p>
      </div>
      <ImportWizardClient />
    </div>
  );
}
