'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, FileCode2, ShieldAlert } from 'lucide-react';
import type { BoldLabsTemplateDefinition, TemplateLintResult } from '@/lib/meta/templates';

interface TemplateWithLint {
  template: BoldLabsTemplateDefinition;
  lint: TemplateLintResult;
}

export function TemplatesPreviewClient({ items }: { items: TemplateWithLint[] }) {
  const [langFilter, setLangFilter] = useState<'all' | 'en' | 'ta'>('all');
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'retailer' | 'internal'>('all');
  const [dryRunOutput, setDryRunOutput] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (langFilter !== 'all' && item.template.language !== langFilter) return false;
      if (audienceFilter !== 'all' && item.template.audience !== audienceFilter) return false;
      return true;
    });
  }, [items, langFilter, audienceFilter]);

  const inspectDryRun = async () => {
    const res = await fetch('/api/meta/templates/seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: true }),
    });
    const json = await res.json();
    setDryRunOutput(JSON.stringify(json.payloads?.slice(0, 2), null, 2));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'en', 'ta'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLangFilter(lang)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                langFilter === lang
                  ? 'bg-[var(--deep-ink)] text-white'
                  : 'bg-[var(--ledger-paper)] text-[var(--muted-ink)]'
              }`}
            >
              {lang === 'all' ? 'All Languages (15)' : lang === 'en' ? 'English (10)' : 'தமிழ் Tamil (5)'}
            </button>
          ))}

          <span className="mx-1 text-[var(--ledger-border)]">|</span>

          {(['all', 'retailer', 'internal'] as const).map((aud) => (
            <button
              key={aud}
              type="button"
              onClick={() => setAudienceFilter(aud)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                audienceFilter === aud
                  ? 'bg-[var(--settled-emerald)] text-white'
                  : 'bg-[var(--ledger-paper)] text-[var(--muted-ink)]'
              }`}
            >
              {aud}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={inspectDryRun}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ledger-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ledger-paper)]"
        >
          <FileCode2 className="h-3.5 w-3.5" />
          Verify Meta API Payload (Dry Run)
        </button>
      </div>

      {dryRunOutput && (
        <pre className="max-h-72 overflow-auto rounded-xl border border-[var(--ledger-border)] bg-[var(--deep-ink)] p-4 font-mono-num text-[11px] text-emerald-200">
          {dryRunOutput}
        </pre>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map(({ template, lint }) => {
          const body = template.components.find((c) => c.type === 'BODY')?.text ?? '';
          const footer = template.components.find((c) => c.type === 'FOOTER')?.text;
          const buttons = template.components.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
          const hasDocHeader = template.components.some((c) => c.type === 'HEADER' && c.format === 'DOCUMENT');

          return (
            <div
              key={`${template.name}-${template.language}`}
              className="flex flex-col justify-between rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <code className="font-mono-num text-xs font-semibold text-[var(--deep-ink)]">
                      {template.name}
                    </code>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[var(--ledger-paper)] px-2 py-0.5 font-semibold uppercase">
                        {template.language}
                      </span>
                      <span className="rounded bg-[var(--settled-emerald-soft)] px-2 py-0.5 font-semibold text-[var(--settled-emerald)]">
                        {template.category} · ₹0.115
                      </span>
                      {hasDocHeader && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          PDF Header
                        </span>
                      )}
                    </div>
                  </div>
                  {lint.valid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--settled-emerald)]">
                      <CheckCircle2 className="h-4 w-4" />
                      Guardrail OK
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--broken-crimson)]">
                      <ShieldAlert className="h-4 w-4" />
                      Lint Failed
                    </span>
                  )}
                </div>

                <p className="mt-3 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3 text-xs leading-relaxed text-[var(--deep-ink)]">
                  {body}
                </p>
                {footer && <p className="mt-1.5 text-[11px] text-[var(--muted-ink)]">Footer: {footer}</p>}
              </div>

              {buttons.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--ledger-border)] pt-3">
                  {buttons.map((b) => (
                    <span
                      key={b.text}
                      className="rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--deep-ink)]"
                    >
                      {b.type === 'URL' ? '🔗 ' : '↩ '}
                      {b.text} <span className="text-[var(--muted-ink)]">({b.text.length}/25)</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
