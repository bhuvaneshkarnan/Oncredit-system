import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { decryptSecret } from '@/lib/crypto';
import {
  createWabaMessageTemplate,
  uploadResumableTemplateSample,
} from '@/lib/meta/client';
import {
  CORE_UTILITY_TEMPLATES,
  lintMetaUtilityTemplate,
  toMetaCreateTemplatePayload,
} from '@/lib/meta/templates';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

const SeedSchema = z.object({
  orgId: z.string().uuid().optional(),
  wabaId: z.string().min(1).optional(),
  dryRun: z.boolean().optional().default(false),
});

const MINIMAL_SAMPLE_PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF'
);

export async function POST(req: NextRequest) {
  let body: z.infer<typeof SeedSchema>;
  try {
    const res = SeedSchema.safeParse(await req.json());
    if (!res.success) {
      return NextResponse.json({ error: 'Invalid request', issues: res.error.flatten() }, { status: 400 });
    }
    body = res.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const lintReports = CORE_UTILITY_TEMPLATES.map((tpl) => ({
    name: tpl.name,
    language: tpl.language,
    ...lintMetaUtilityTemplate(tpl),
  }));

  const failing = lintReports.filter((r) => !r.valid);
  if (failing.length > 0) {
    return NextResponse.json({ error: 'Template guardrail lint failed', failing }, { status: 422 });
  }

  if (body.dryRun) {
    return NextResponse.json({
      ok: true,
      dryRun: true,
      count: CORE_UTILITY_TEMPLATES.length,
      lintReports,
      payloads: CORE_UTILITY_TEMPLATES.map(toMetaCreateTemplatePayload),
    });
  }

  let wabaId = body.wabaId;
  let accessToken = process.env.META_TECH_PROVIDER_SYSTEM_TOKEN ?? '';

  if (body.orgId && isDatabaseConfigured()) {
    const prisma = getPrisma();
    const org = await prisma.organization.findUnique({
      where: { id: body.orgId },
      select: { wabaId: true },
    });
    if (!wabaId) wabaId = org?.wabaId ?? undefined;

    const secret = await prisma.organizationSecret.findUnique({
      where: { orgId: body.orgId },
      select: { metaAccessTokenEnc: true },
    });
    const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
    if (secret?.metaAccessTokenEnc && encKey) {
      accessToken = decryptSecret(secret.metaAccessTokenEnc, encKey);
    }
  }

  if (!wabaId || !accessToken) {
    return NextResponse.json(
      { error: 'wabaId and a valid Meta access token (or orgId with stored token) are required.' },
      { status: 400 }
    );
  }

  const docHandle = await uploadResumableTemplateSample(
    MINIMAL_SAMPLE_PDF,
    'boldlabs-statement-sample.pdf',
    'application/pdf',
    accessToken
  );

  const results: Array<{
    name: string;
    language: string;
    status: string;
    id?: string;
    category?: string;
    error?: string;
  }> = [];

  for (const tpl of CORE_UTILITY_TEMPLATES) {
    const payload = toMetaCreateTemplatePayload(tpl);
    const patchedComponents = payload.components.map((comp) => {
      if (comp.type === 'HEADER' && comp.format === 'DOCUMENT') {
        return {
          ...comp,
          example: { header_handle: [docHandle] },
        };
      }
      return comp;
    });

    try {
      const created = await createWabaMessageTemplate(
        wabaId,
        { ...payload, components: patchedComponents },
        accessToken
      );

      results.push({
        name: tpl.name,
        language: tpl.language,
        status: created.status,
        id: created.id,
        category: created.category,
      });

      if (body.orgId && isDatabaseConfigured()) {
        const prisma = getPrisma();
        const bodyText = tpl.components.find((c) => c.type === 'BODY')?.text ?? '';
        const componentsJson = JSON.parse(JSON.stringify(patchedComponents)) as Prisma.InputJsonValue;
        await prisma.template.upsert({
          where: {
            orgId_name_language: {
              orgId: body.orgId,
              name: tpl.name,
              language: tpl.language,
            },
          },
          update: {
            metaCategory: created.category,
            metaStatus: created.status,
            metaTemplateId: created.id,
            body: bodyText,
            componentsJson,
            lastSyncedAt: new Date(),
          },
          create: {
            orgId: body.orgId,
            name: tpl.name,
            language: tpl.language,
            requestedCategory: tpl.category,
            metaCategory: created.category,
            metaStatus: created.status,
            metaTemplateId: created.id,
            body: bodyText,
            componentsJson,
            lastSyncedAt: new Date(),
          },
        });
      }
    } catch (err) {
      results.push({
        name: tpl.name,
        language: tpl.language,
        status: 'SUBMISSION_ERROR',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  return NextResponse.json({
    ok: results.every((r) => r.status !== 'SUBMISSION_ERROR'),
    submitted: results.length,
    results,
  });
}
