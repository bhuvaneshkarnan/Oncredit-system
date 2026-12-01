import { NextResponse } from 'next/server';
import { getPublicMetaConfig } from '@/lib/meta/config';
import { isDatabaseConfigured } from '@/lib/prisma';

export async function GET() {
  const meta = getPublicMetaConfig();
  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    readiness: {
      metaAppId: meta.appId,
      metaConfigId: meta.configId,
      embeddedSignupVersion: meta.embeddedSignupVersion,
      metaAppSecretConfigured: Boolean(process.env.META_APP_SECRET),
      metaWebhookVerifyTokenConfigured: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
      whatsappOtpConfigured: Boolean(
        process.env.META_OPS_ALERT_PHONE_NUMBER_ID && process.env.META_TECH_PROVIDER_SYSTEM_TOKEN
      ),
      databaseConfigured: isDatabaseConfigured(),
      betterAuthSecretConfigured: Boolean(process.env.BETTER_AUTH_SECRET),
      secretsEncryptionKeyConfigured: Boolean(process.env.APP_SECRETS_ENCRYPTION_KEY),
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    },
  });
}
