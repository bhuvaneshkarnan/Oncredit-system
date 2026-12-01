import { NextRequest, NextResponse } from 'next/server';
import { getPublicMetaConfig } from '@/lib/meta/config';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

function cleanEnv(value?: string): string | undefined {
  const cleaned = value?.trim().replace(/^["']|["']$/g, '').trim();
  return cleaned || undefined;
}

export async function GET(req: NextRequest) {
  const meta = getPublicMetaConfig();
  const phoneId = cleanEnv(process.env.META_OPS_ALERT_PHONE_NUMBER_ID);
  const sysToken = cleanEnv(process.env.META_TECH_PROVIDER_SYSTEM_TOKEN);

  let diagnostics: Record<string, unknown> | undefined;
  if (req.nextUrl.searchParams.get('verify') === 'meta') {
    let dbOk = false;
    let dbError: string | undefined;
    if (isDatabaseConfigured()) {
      try {
        await getPrisma().verification.count();
        dbOk = true;
      } catch (err) {
        dbError = err instanceof Error ? err.message : 'Database check failed';
      }
    }

    let metaCheck: Record<string, unknown> = { checked: false };
    if (phoneId && sysToken) {
      if (phoneId.startsWith('<') || sysToken.startsWith('<')) {
        metaCheck = {
          checked: true,
          ok: false,
          error: 'Env var contains placeholder <...> text instead of real value',
        };
      } else {
        try {
          const r = await fetch(
            `https://graph.facebook.com/${meta.graphApiVersion}/${encodeURIComponent(phoneId)}?fields=id,display_phone_number,status`,
            { headers: { Authorization: `Bearer ${sysToken}` } }
          );
          const body = (await r.json()) as Record<string, unknown>;
          metaCheck = r.ok
            ? {
                checked: true,
                ok: true,
                id: body.id,
                displayPhoneNumber: body.display_phone_number,
                status: body.status,
              }
            : { checked: true, ok: false, statusCode: r.status, error: body.error ?? body };
        } catch (err) {
          metaCheck = {
            checked: true,
            ok: false,
            error: err instanceof Error ? err.message : 'Fetch error',
          };
        }
      }
    }

    diagnostics = {
      dbOk,
      dbError,
      phoneIdLooksNumeric: Boolean(phoneId && /^\d+$/.test(phoneId)),
      tokenLooksValidPrefix: Boolean(sysToken && sysToken.startsWith('EAA')),
      metaCheck,
    };
  }

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    readiness: {
      metaAppId: meta.appId,
      metaConfigId: meta.configId,
      embeddedSignupVersion: meta.embeddedSignupVersion,
      metaAppSecretConfigured: Boolean(process.env.META_APP_SECRET),
      metaWebhookVerifyTokenConfigured: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
      whatsappOtpConfigured: Boolean(phoneId && sysToken),
      databaseConfigured: isDatabaseConfigured(),
      betterAuthSecretConfigured: Boolean(process.env.BETTER_AUTH_SECRET),
      secretsEncryptionKeyConfigured: Boolean(process.env.APP_SECRETS_ENCRYPTION_KEY),
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    },
    ...(diagnostics ? { diagnostics } : {}),
  });
}
