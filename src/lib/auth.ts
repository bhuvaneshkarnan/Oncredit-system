import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { phoneNumber } from 'better-auth/plugins/phone-number';
import { getBaseAppUrl, getTrustedAuthOrigins } from '@/lib/app-url';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';

type AuthInstance = ReturnType<typeof createAuthInstance>;

let cachedAuth: AuthInstance | null = null;

function createAuthInstance() {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET || 'dev-only-secret-change-in-production-32chars',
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
          const phoneNumberId = process.env.META_OPS_ALERT_PHONE_NUMBER_ID;
          const token = process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;

          // Uses Bold Labs' own WABA via WhatsApp (avoids India DLT SMS delays)
          if (normalized && phoneNumberId && token) {
            await defaultWhatsAppChannel.sendTemplate({
              phoneNumberId,
              accessToken: token,
              to: normalized,
              templateName: process.env.META_AUTH_OTP_TEMPLATE_NAME ?? 'boldlabs_staff_login_otp',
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
          }

          if (process.env.NODE_ENV !== 'production') {
            console.info(`[AuthOTP][Dev] OTP for ${rawPhone}: ${code}`);
            return;
          }
          throw new Error('WhatsApp OTP delivery credentials are not configured.');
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
