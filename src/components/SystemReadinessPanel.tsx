import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Database } from 'lucide-react';
import { getPublicMetaConfig } from '@/lib/meta/config';
import { CORE_UTILITY_TEMPLATES, lintMetaUtilityTemplate } from '@/lib/meta/templates';
import { isDatabaseConfigured } from '@/lib/prisma';

export function SystemReadinessPanel() {
  const meta = getPublicMetaConfig();
  const dbReady = isDatabaseConfigured();
  const authSecretReady = Boolean(process.env.BETTER_AUTH_SECRET);
  const appSecretReady = Boolean(process.env.META_APP_SECRET);
  const verifyTokenReady = Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN);
  const otpReady = Boolean(
    process.env.META_OPS_ALERT_PHONE_NUMBER_ID && process.env.META_TECH_PROVIDER_SYSTEM_TOKEN
  );
  const encKeyReady = Boolean(process.env.APP_SECRETS_ENCRYPTION_KEY);

  const passingTemplates = CORE_UTILITY_TEMPLATES.filter((t) => lintMetaUtilityTemplate(t).valid).length;

  const checks = [
    {
      label: 'Meta App & Embedded Signup v4 Config',
      ok: Boolean(meta.appId && meta.configId),
      detail: `App ${meta.appId} · Config ${meta.configId}`,
    },
    {
      label: 'Meta App Secret (HMAC + OAuth Exchange)',
      ok: appSecretReady,
      detail: appSecretReady ? 'Configured' : 'Set META_APP_SECRET',
    },
    {
      label: 'Meta Webhook Verify Token',
      ok: verifyTokenReady,
      detail: verifyTokenReady ? 'Configured' : 'Set META_WEBHOOK_VERIFY_TOKEN',
    },
    {
      label: 'WhatsApp OTP Sender (Phone ID + System Token)',
      ok: otpReady,
      detail: otpReady ? 'Configured' : 'Set META_OPS_ALERT_PHONE_NUMBER_ID & System Token',
    },
    {
      label: 'PostgreSQL + Prisma 7 Connection',
      ok: dbReady,
      detail: dbReady ? 'Configured' : 'Set DATABASE_URL',
    },
    {
      label: 'Better Auth Secret',
      ok: authSecretReady,
      detail: authSecretReady ? 'Configured' : 'Set BETTER_AUTH_SECRET',
    },
    {
      label: 'AES-256-GCM Secret Encryption Key',
      ok: encKeyReady,
      detail: encKeyReady ? 'Configured' : 'Set APP_SECRETS_ENCRYPTION_KEY',
    },
    {
      label: '15 EN/TA Utility Templates Linted',
      ok: passingTemplates === 15,
      detail: `${passingTemplates}/15 pass Utility guardrails`,
    },
  ];

  return (
    <section className="rounded-[14px] border border-[#eef0f4] bg-white p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[#111827]" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#111827]">
            Environment &amp; Integration Readiness
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs font-medium text-[#118c7d]">
          <Link href="/onboarding/whatsapp" className="hover:underline">
            WhatsApp Setup
          </Link>
          <Link href="/templates" className="hover:underline">
            Templates
          </Link>
          <Link href="/imports" className="hover:underline">
            ERP Imports
          </Link>
        </div>
      </div>
      <div className="divide-y divide-[#f3f4f6]">
        {checks.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-4 py-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              {item.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#118c7d]" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--overdue-amber)]" />
              )}
              <span className="font-medium text-[#111827]">{item.label}</span>
            </div>
            <span className="font-mono-num text-xs text-[#6b7280]">{item.detail}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
