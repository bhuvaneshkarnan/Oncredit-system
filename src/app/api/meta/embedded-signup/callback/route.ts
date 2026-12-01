import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { encryptSecret } from '@/lib/crypto';
import {
  exchangeEmbeddedSignupCode,
  listWabaPhoneNumbers,
  MetaApiError,
  registerCloudPhoneNumber,
  subscribeAppToWaba,
} from '@/lib/meta/client';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

const CallbackSchema = z.object({
  code: z.string().min(1),
  wabaId: z.string().min(1),
  phoneNumberId: z.string().optional(),
  businessId: z.string().optional(),
  redirectUri: z.string().url().optional(),
  orgId: z.string().uuid().optional(),
  orgName: z.string().min(1).optional(),
  ownerName: z.string().min(1).optional(),
  ownerPhone: z.string().min(8).optional(),
  cloudRegisterPin: z.string().regex(/^\d{6}$/).optional(),
});

export async function POST(req: NextRequest) {
  let parsedBody: z.infer<typeof CallbackSchema>;
  try {
    const json = await req.json();
    const res = CallbackSchema.safeParse(json);
    if (!res.success) {
      return NextResponse.json(
        { error: 'Invalid onboarding callback payload', issues: res.error.flatten() },
        { status: 400 }
      );
    }
    parsedBody = res.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const tokenRes = await exchangeEmbeddedSignupCode({
      code: parsedBody.code,
      redirectUri: parsedBody.redirectUri,
    });
    const accessToken = tokenRes.access_token;

    await subscribeAppToWaba(parsedBody.wabaId, accessToken);

    const numbers = await listWabaPhoneNumbers(parsedBody.wabaId, accessToken);
    const matchedPhone = numbers.find((n) => n.id === parsedBody.phoneNumberId) ?? numbers[0] ?? null;

    const coexistenceEnabled = Boolean(matchedPhone?.is_on_biz_app);
    const resolvedPhoneId = matchedPhone?.id ?? parsedBody.phoneNumberId ?? null;

    if (resolvedPhoneId && !coexistenceEnabled && parsedBody.cloudRegisterPin) {
      await registerCloudPhoneNumber(resolvedPhoneId, parsedBody.cloudRegisterPin, accessToken);
    }

    let persistedOrgId: string | null = parsedBody.orgId ?? null;
    if (isDatabaseConfigured()) {
      const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
      if (!encKey) {
        return NextResponse.json(
          { error: 'APP_SECRETS_ENCRYPTION_KEY is required before storing Meta tokens.' },
          { status: 500 }
        );
      }

      const prisma = getPrisma();
      const orgData = {
        wabaId: parsedBody.wabaId,
        phoneNumberId: resolvedPhoneId,
        metaBusinessId: parsedBody.businessId ?? null,
        whatsappNumber: matchedPhone?.display_phone_number ?? null,
        coexistenceEnabled,
        messagingTier: matchedPhone?.messaging_limit_tier ?? null,
        qualityRating: matchedPhone?.quality_rating ?? null,
        onboardingStatus: 'whatsapp_connected',
      };

      if (persistedOrgId) {
        await prisma.organization.update({
          where: { id: persistedOrgId },
          data: orgData,
        });
      } else {
        const createdOrg = await prisma.organization.upsert({
          where: { wabaId: parsedBody.wabaId },
          update: orgData,
          create: {
            ...orgData,
            name: parsedBody.orgName ?? matchedPhone?.verified_name ?? `WABA ${parsedBody.wabaId}`,
            ownerName: parsedBody.ownerName ?? 'Owner',
            ownerPhone: parsedBody.ownerPhone ?? matchedPhone?.display_phone_number ?? '',
          },
          select: { id: true },
        });
        persistedOrgId = createdOrg.id;
      }

      const encryptedToken = encryptSecret(accessToken, encKey);
      const tokenExpiresAt = tokenRes.expires_in
        ? new Date(Date.now() + tokenRes.expires_in * 1000)
        : null;

      await prisma.organizationSecret.upsert({
        where: { orgId: persistedOrgId },
        update: {
          metaAccessTokenEnc: encryptedToken,
          metaTokenExpiresAt: tokenExpiresAt,
        },
        create: {
          orgId: persistedOrgId,
          metaAccessTokenEnc: encryptedToken,
          metaTokenExpiresAt: tokenExpiresAt,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      orgId: persistedOrgId,
      wabaId: parsedBody.wabaId,
      phoneNumberId: resolvedPhoneId,
      displayPhoneNumber: matchedPhone?.display_phone_number ?? null,
      verifiedName: matchedPhone?.verified_name ?? null,
      coexistenceEnabled,
      qualityRating: matchedPhone?.quality_rating ?? null,
      messagingTier: matchedPhone?.messaging_limit_tier ?? null,
    });
  } catch (err) {
    if (err instanceof MetaApiError) {
      return NextResponse.json(
        {
          error: err.message,
          metaCode: err.code,
          metaSubcode: err.subcode,
          fbtraceId: err.fbtraceId,
        },
        { status: err.status >= 400 ? err.status : 502 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Embedded signup callback failed' },
      { status: 500 }
    );
  }
}
