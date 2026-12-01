import { TemplatesPreviewClient } from '@/components/TemplatesPreviewClient';
import { CORE_UTILITY_TEMPLATES, lintMetaUtilityTemplate } from '@/lib/meta/templates';

export default function TemplatesPage() {
  const items = CORE_UTILITY_TEMPLATES.map((template) => ({
    template,
    lint: lintMetaUtilityTemplate(template),
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[var(--deep-ink)]">
          Meta Utility Templates &amp; Guardrail Linter
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-ink)]">
          All 15 launch templates (10 English/Tamil retailer-facing + 5 English internal alerts) validated for
          invoice-only wording and Meta&apos;s 25-character button constraint.
        </p>
      </div>
      <TemplatesPreviewClient items={items} />
    </div>
  );
}
