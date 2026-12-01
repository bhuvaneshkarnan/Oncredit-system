import Link from 'next/link';
import { ArrowRight, CheckCircle2, AlertTriangle, Database, MessageSquare, FileSpreadsheet, Shield } from 'lucide-react';
import { getPublicMetaConfig } from '@/lib/meta/config';
import { CORE_UTILITY_TEMPLATES, lintMetaUtilityTemplate } from '@/lib/meta/templates';
import { isDatabaseConfigured } from '@/lib/prisma';

export default function HomePage() {
  const meta = getPublicMetaConfig();
  const dbReady = isDatabaseConfigured();
  const authSecretReady = Boolean(process.env.BETTER_AUTH_SECRET);
  const appSecretReady = Boolean(process.env.META_APP_SECRET);
  const verifyTokenReady = Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN);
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
      detail: appSecretReady ? 'Configured' : 'Set META_APP_SECRET in .env.local',
    },
    {
      label: 'Meta Webhook Verify Token',
      ok: verifyTokenReady,
      detail: verifyTokenReady ? 'Configured' : 'Set META_WEBHOOK_VERIFY_TOKEN in .env.local',
    },
    {
      label: 'PostgreSQL + Prisma 7 Connection',
      ok: dbReady,
      detail: dbReady ? 'Configured' : 'Set DATABASE_URL + run pnpm db:migrate',
    },
    {
      label: 'Better Auth Secret (Email + WhatsApp OTP)',
      ok: authSecretReady,
      detail: authSecretReady ? 'Configured' : 'Set BETTER_AUTH_SECRET in .env.local',
    },
    {
      label: 'AES-256-GCM Secret Encryption Key',
      ok: encKeyReady,
      detail: encKeyReady ? 'Configured' : 'Set APP_SECRETS_ENCRYPTION_KEY in .env.local',
    },
    {
      label: '15 EN/TA Utility Templates Linted',
      ok: passingTemplates === 15,
      detail: `${passingTemplates}/15 pass Utility guardrails`,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--settled-emerald)]">
              Phase 1 Engineering Vertical Slice
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--deep-ink)]">
              One-Day Distributor Onboarding &amp; Collection Core
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted-ink)]">
              Built directly on Meta Cloud API Embedded Signup v4 (with WhatsApp Business App Coexistence),
              PostgreSQL + Prisma ORM, Better Auth (Email + WhatsApp OTP), DPDP consent auditing, and
              Tally/Busy hierarchical Excel ingestion.
            </p>
          </div>
          <Link
            href="/onboarding/whatsapp"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95"
          >
            Launch WhatsApp Setup
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Link
          href="/onboarding/whatsapp"
          className="group rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5 transition-colors hover:border-[var(--deep-ink)]"
        >
          <div className="flex items-center justify-between">
            <Shield className="h-5 w-5 text-[var(--settled-emerald)]" />
            <span className="font-mono-num text-xs text-[var(--muted-ink)]">ES v4 · Coexistence</span>
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--deep-ink)]">Meta Embedded Signup</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted-ink)]">
            Connect merchant WABA via <code className="font-mono-num">FB.login</code> or Hosted URL,
            exchange OAuth code, subscribe webhooks, and detect mobile Coexistence automatically.
          </p>
        </Link>

        <Link
          href="/templates"
          className="group rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5 transition-colors hover:border-[var(--deep-ink)]"
        >
          <div className="flex items-center justify-between">
            <MessageSquare className="h-5 w-5 text-[var(--settled-emerald)]" />
            <span className="font-mono-num text-xs text-[var(--muted-ink)]">₹0.115 / Utility</span>
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--deep-ink)]">15 EN &amp; Tamil Templates</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted-ink)]">
            Inspect Friendly/Firm reminders, Promise follow-ups, Receipts, Statements, and internal alerts
            with automatic promotional-phrase linting.
          </p>
        </Link>

        <Link
          href="/imports"
          className="group rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5 transition-colors hover:border-[var(--deep-ink)]"
        >
          <div className="flex items-center justify-between">
            <FileSpreadsheet className="h-5 w-5 text-[var(--settled-emerald)]" />
            <span className="font-mono-num text-xs text-[var(--muted-ink)]">Tally · Busy · CSV</span>
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--deep-ink)]">ERP Import Validator</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted-ink)]">
            Test real distributor XLSX/CSV files against Indian phone normalization, FY scoping,{' '}
            <code className="font-mono-num">Dr/Cr</code> amounts, and Tally grouped rows.
          </p>
        </Link>
      </section>

      <section className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--deep-ink)]" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--deep-ink)]">
            Environment &amp; Integration Readiness
          </h2>
        </div>
        <div className="divide-y divide-[var(--ledger-border)]">
          {checks.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-4 py-3 text-sm">
              <div className="flex items-center gap-2.5">
                {item.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--settled-emerald)]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--overdue-amber)]" />
                )}
                <span className="font-medium text-[var(--deep-ink)]">{item.label}</span>
              </div>
              <span className="font-mono-num text-xs text-[var(--muted-ink)]">{item.detail}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
