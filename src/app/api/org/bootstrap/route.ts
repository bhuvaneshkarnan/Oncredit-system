import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, getOptionalStaffContext, getSessionUser, handleApiError } from '@/lib/tenant-context';

const BootstrapSchema = z.object({
  businessName: z.string().min(2).max(120).optional(),
  ownerName: z.string().min(2).max(100).optional(),
  ownerPhone: z.string().min(8).optional(),
  upiId: z.string().max(100).optional(),
  defaultLanguage: z.enum(['en', 'ta']).optional().default('en'),
});

const DEFAULT_REMINDER_RULES = [
  { daysOffset: -2, tone: 'friendly', templateName: 'boldlabs_payment_reminder_friendly' },
  { daysOffset: 0, tone: 'friendly', templateName: 'boldlabs_payment_reminder_friendly' },
  { daysOffset: 3, tone: 'friendly', templateName: 'boldlabs_payment_reminder_friendly' },
  { daysOffset: 7, tone: 'friendly', templateName: 'boldlabs_payment_reminder_friendly' },
  { daysOffset: 15, tone: 'firm', templateName: 'boldlabs_payment_reminder_firm' },
  { daysOffset: 30, tone: 'firm', templateName: 'boldlabs_payment_reminder_firm' },
];

/**
 * Links an authenticated Better Auth user to an invited StaffUser row (by phone/email)
 * or creates a new Distributor Organization + Owner StaffUser with default reminder rules.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user?.id) {
      throw new ApiHttpError(401, 'Sign in first before creating or linking a workspace.');
    }

    const existing = await getOptionalStaffContext();
    if (existing) {
      return NextResponse.json({
        ok: true,
        linkedExisting: true,
        orgId: existing.orgId,
        role: existing.role,
      });
    }

    const body = BootstrapSchema.parse(await req.json());
    const prisma = getPrisma();

    const userPhoneRaw = (user as { phoneNumber?: string | null }).phoneNumber;
    const normalizedPhone =
      normalizeIndianPhone(body.ownerPhone ?? userPhoneRaw ?? '') ?? null;

    // 1. Check if an owner pre-invited this staff user by phone or email
    const invitedStaff = await prisma.staffUser.findFirst({
      where: {
        authUserId: null,
        active: true,
        OR: [
          ...(normalizedPhone ? [{ normalizedPhone }] : []),
          ...(user.email && !user.email.endsWith('@phone.boldlabs.local')
            ? [{ email: user.email }]
            : []),
        ],
      },
    });

    if (invitedStaff) {
      await prisma.staffUser.update({
        where: { id: invitedStaff.id },
        data: { authUserId: user.id },
      });
      return NextResponse.json({
        ok: true,
        linkedInvitedStaff: true,
        orgId: invitedStaff.orgId,
        role: invitedStaff.role,
      });
    }

    // 2. Otherwise create a fresh Distributor Organization + Owner membership
    if (!body.businessName) {
      throw new ApiHttpError(400, 'Business name is required to create a new distributor account.');
    }

    const ownerName = body.ownerName?.trim() || user.name || 'Owner';
    const ownerPhone = normalizedPhone ?? body.ownerPhone?.trim() ?? '910000000000';

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: body.businessName!.trim(),
          ownerName,
          ownerPhone,
          upiId: body.upiId?.trim() || null,
          defaultLanguage: body.defaultLanguage,
          approvalModeEnabled: true,
          approvalModeUntil: new Date(Date.now() + 14 * 86_400_000),
        },
      });

      const staff = await tx.staffUser.create({
        data: {
          authUserId: user.id,
          orgId: org.id,
          name: ownerName,
          phone: ownerPhone,
          normalizedPhone: ownerPhone,
          email: user.email,
          role: 'owner',
          active: true,
        },
      });

      await tx.reminderRule.createMany({
        data: DEFAULT_REMINDER_RULES.map((r) => ({
          orgId: org.id,
          ...r,
          active: true,
        })),
      });

      await tx.activityLog.create({
        data: {
          orgId: org.id,
          actorUserId: staff.id,
          actorRole: 'owner',
          action: 'org.created',
          objectType: 'organization',
          objectId: org.id,
          metadata: { businessName: org.name },
        },
      });

      return { org, staff };
    });

    return NextResponse.json({
      ok: true,
      orgId: created.org.id,
      staffId: created.staff.id,
      role: 'owner',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
