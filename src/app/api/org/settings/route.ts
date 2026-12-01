import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { encryptSecret } from '@/lib/crypto';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

const UpdateSettingsSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  ownerName: z.string().min(2).max(100).optional(),
  ownerPhone: z.string().min(8).optional(),
  upiId: z.string().max(120).nullable().optional(),
  razorpayMode: z.enum(['none', 'upi_only', 'keys', 'partner']).optional(),
  defaultLanguage: z.enum(['en', 'ta']).optional(),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  blockSundays: z.boolean().optional(),
  blockedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  maxRemindersPerWeek: z.number().int().min(1).max(7).optional(),
  staleLimitDays: z.number().int().min(1).max(60).optional(),
  approvalModeEnabled: z.boolean().optional(),
  dailySummaryTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  monthlyReportTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  mondayNudgeDay: z.number().int().min(0).max(6).optional(),
  mondayNudgeTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  salesmanCanRecordPayment: z.boolean().optional(),
  largePaymentAlertAmount: z.number().min(1000).optional(),
  razorpayKeyId: z.string().max(120).optional(),
  razorpayKeySecret: z.string().max(200).optional(),
  razorpayWebhookSecret: z.string().max(200).optional(),
});

export async function GET() {
  try {
    const ctx = await requireStaffContext(['owner']);
    const prisma = getPrisma();

    const [org, secret] = await Promise.all([
      prisma.organization.findUnique({ where: { id: ctx.orgId } }),
      prisma.organizationSecret.findUnique({
        where: { orgId: ctx.orgId },
        select: {
          razorpayKeyId: true,
          razorpayKeySecretEnc: true,
          razorpayWebhookSecretEnc: true,
          metaAccessTokenEnc: true,
        },
      }),
    ]);

    return NextResponse.json({
      organization: org,
      secretsStatus: {
        hasMetaToken: Boolean(secret?.metaAccessTokenEnc),
        razorpayKeyId: secret?.razorpayKeyId ?? null,
        hasRazorpayKeySecret: Boolean(secret?.razorpayKeySecretEnc),
        hasRazorpayWebhookSecret: Boolean(secret?.razorpayWebhookSecretEnc),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const body = UpdateSettingsSchema.parse(await req.json());
    const prisma = getPrisma();

    const existingOrg = await prisma.organization.findUnique({
      where: { id: ctx.orgId },
      select: { settings: true },
    });
    const currentSettings = (existingOrg?.settings as Record<string, unknown> | null) ?? {};

    const nextSettings = {
      ...currentSettings,
      ...(body.salesmanCanRecordPayment !== undefined
        ? { salesmanCanRecordPayment: body.salesmanCanRecordPayment }
        : {}),
      ...(body.largePaymentAlertAmount !== undefined
        ? { largePaymentAlertAmount: body.largePaymentAlertAmount }
        : {}),
    };

    const normalizedOwnerPhone = body.ownerPhone ? normalizeIndianPhone(body.ownerPhone) : undefined;

    await prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: ctx.orgId },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.ownerName !== undefined ? { ownerName: body.ownerName } : {}),
          ...(body.ownerPhone !== undefined
            ? { ownerPhone: normalizedOwnerPhone ?? body.ownerPhone }
            : {}),
          ...(body.upiId !== undefined ? { upiId: body.upiId } : {}),
          ...(body.razorpayMode !== undefined ? { razorpayMode: body.razorpayMode } : {}),
          ...(body.defaultLanguage !== undefined ? { defaultLanguage: body.defaultLanguage } : {}),
          ...(body.quietHoursStart !== undefined ? { quietHoursStart: body.quietHoursStart } : {}),
          ...(body.quietHoursEnd !== undefined ? { quietHoursEnd: body.quietHoursEnd } : {}),
          ...(body.blockSundays !== undefined ? { blockSundays: body.blockSundays } : {}),
          ...(body.blockedDates !== undefined ? { blockedDates: body.blockedDates } : {}),
          ...(body.maxRemindersPerWeek !== undefined
            ? { maxRemindersPerWeek: body.maxRemindersPerWeek }
            : {}),
          ...(body.staleLimitDays !== undefined ? { staleLimitDays: body.staleLimitDays } : {}),
          ...(body.approvalModeEnabled !== undefined
            ? { approvalModeEnabled: body.approvalModeEnabled }
            : {}),
          ...(body.dailySummaryTime !== undefined ? { dailySummaryTime: body.dailySummaryTime } : {}),
          ...(body.monthlyReportTime !== undefined
            ? { monthlyReportTime: body.monthlyReportTime }
            : {}),
          ...(body.mondayNudgeDay !== undefined ? { mondayNudgeDay: body.mondayNudgeDay } : {}),
          ...(body.mondayNudgeTime !== undefined ? { mondayNudgeTime: body.mondayNudgeTime } : {}),
          settings: JSON.parse(JSON.stringify(nextSettings)),
        },
      });

      const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
      if (
        (body.razorpayKeyId !== undefined || body.razorpayKeySecret || body.razorpayWebhookSecret) &&
        encKey
      ) {
        const secretPatch = {
          ...(body.razorpayKeyId !== undefined ? { razorpayKeyId: body.razorpayKeyId || null } : {}),
          ...(body.razorpayKeySecret
            ? { razorpayKeySecretEnc: encryptSecret(body.razorpayKeySecret, encKey) }
            : {}),
          ...(body.razorpayWebhookSecret
            ? { razorpayWebhookSecretEnc: encryptSecret(body.razorpayWebhookSecret, encKey) }
            : {}),
        };
        await tx.organizationSecret.upsert({
          where: { orgId: ctx.orgId },
          update: secretPatch,
          create: { orgId: ctx.orgId, ...secretPatch },
        });
      }

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'org.settings_updated',
          objectType: 'organization',
          objectId: ctx.orgId,
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
