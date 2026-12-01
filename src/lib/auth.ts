import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { phoneNumber } from 'better-auth/plugins/phone-number';
import { getBaseAppUrl, getTrustedAuthOrigins } from '@/lib/app-url';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';

function cleanEnv(value?: string): string | undefined {
  const cleaned = value?.trim().replace(/^["']|["']$/g, '').trim();
  return cleaned || undefined;
}

type AuthInstance = ReturnType<typeof createAuthInstance>;

let cachedAuth: AuthInstance | null = null;

function createAuthInstance() {
  return betterAuth({
    secret:
      cleanEnv(process.env.BETTER_AUTH_SECRET) ||
      'dev-only-secret-change-in-production-32chars',
    baseURL: getBaseAppUrl(),
    trustedOrigins: getTrustedAuthOrigins(),
    database: prismaAdapter(getPrisma(), {
      provider: 'postgresql',
    }),
    emailAndPassword: {
      enabled: true,
    },
    plugins: [
      phoneNumber({
        otpLength: 6,
        phoneNumberValidator: (raw) => Boolean(normalizeIndianPhone(raw)),
        sendOTP: async ({ phoneNumber: rawPhone, code }) => {
          const normalized = normalizeIndianPhone(rawPhone);
          const phoneNumberId = cleanEnv(process.env.META_OPS_ALERT_PHONE_NUMBER_ID);
          const token = cleanEnv(process.env.META_TECH_PROVIDER_SYSTEM_TOKEN);
          const templateName =
            cleanEnv(process.env.META_AUTH_OTP_TEMPLATE_NAME) ?? 'boldlabs_staff_login_otp';

          if (!normalized) {
            throw new APIError('BAD_REQUEST', {
              message: 'Enter a valid 10-digit Indian mobile number.',
            });
          }

          if (phoneNumberId && token) {
            if (phoneNumberId.startsWith('<') || token.startsWith('<')) {
              throw new APIError('BAD_REQUEST', {
                message:
                  'Vercel Meta env var still contains placeholder text (<...>). Paste the real Phone Number ID and EAANv... token.',
              });
            }

            try {
              await defaultWhatsAppChannel.sendTemplate({
                phoneNumberId,
                accessToken: token,
                to: normalized,
                templateName,
                languageCode: 'en',
                components: [
                  {
                    type: 'body',
                    parameters: [{ type: 'text', text: code }],
                  },
                  {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: code }],
                  },
                ],
              });
              return;
            } catch (err) {
              const reason = err instanceof Error ? err.message : 'Meta Graph API rejected OTP send';
              console.error('[AuthOTP][MetaError]', reason);
              throw new APIError('BAD_GATEWAY', {
                message: `WhatsApp OTP failed (${reason})`,
              });
            }
          }

          if (process.env.NODE_ENV !== 'production') {
            console.info(`[AuthOTP][Dev] OTP for ${rawPhone}: ${code}`);
            return;
          }
          throw new APIError('SERVICE_UNAVAILABLE', {
            message: 'WhatsApp OTP delivery credentials are not configured.',
          });
        },
        signUpOnVerification: {
          getTempEmail: (phone) => `${phone.replace(/\D/g, '')}@phone.boldlabs.local`,
          getTempName: (phone) => `Staff ${phone}`,
        },
      }),
    ],
  });
}

export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuthInstance();
  }
  return cachedAuth;
}
