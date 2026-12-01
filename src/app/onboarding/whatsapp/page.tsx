import { MetaEmbeddedSignupClient } from '@/components/MetaEmbeddedSignupClient';
import { getPublicMetaConfig } from '@/lib/meta/config';

export default function WhatsAppOnboardingPage() {
  const config = getPublicMetaConfig();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">
          Meta Tech Partner — WhatsApp Onboarding
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          Connect a distributor&apos;s WhatsApp Business Account via Embedded Signup {config.embeddedSignupVersion},
          auto-subscribe webhooks, and seed all 15 invoice-only Utility templates.
        </p>
      </div>

      <MetaEmbeddedSignupClient config={config} />
    </div>
  );
}
