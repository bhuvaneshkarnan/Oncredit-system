import { ConsentCenterClient } from '@/components/ConsentCenterClient';

export default function ConsentPage() {
  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">
          DPDP &amp; WhatsApp Consent Center
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Print your bilingual Consent QR standee for retailer counters and track customers awaiting opt-in.
        </p>
      </div>
      <ConsentCenterClient />
    </div>
  );
}
