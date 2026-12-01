import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

/**
 * PRD Section 4.14: DPDP Act right to erasure — scrubs personal details (name, phone, area, notes,
 * message text, promise/task notes) while retaining anonymized invoice & payment amounts under
 * "Deleted Customer" for tax/accounting compliance.
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const { id } = await context.params;
    const prisma = getPrisma();

    const existing = await prisma.customer.findFirst({
      where: { id, orgId: ctx.orgId },
      select: { id: true, normalizedPhone: true, normalizedAltPhone: true, anonymizedAt: true },
    });
    if (!existing) {
      throw new ApiHttpError(404, 'Customer not found.');
    }

    const phonesToScrub = [existing.normalizedPhone, existing.normalizedAltPhone].filter(
      (p): p is string => Boolean(p)
    );

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id },
        data: {
          name: 'Deleted Customer',
          phone: null,
          normalizedPhone: null,
          altPhone: null,
          normalizedAltPhone: null,
          area: null,
          notes: null,
          optOut: true,
          consentStatus: 'revoked',
          consentDate: now,
          consentSource: 'dpdp_erasure',
          anonymizedAt: now,
        },
      });

      await tx.message.updateMany({
        where: { orgId: ctx.orgId, customerId: id },
        data: { body: '[Redacted per DPDP erasure]' },
      });

      await tx.promiseToPay.updateMany({
        where: { orgId: ctx.orgId, customerId: id },
        data: { note: null },
      });

      await tx.taskAlert.updateMany({
        where: { orgId: ctx.orgId, customerId: id },
        data: { note: '[Redacted]', payload: {} },
      });

      await tx.payment.updateMany({
        where: { orgId: ctx.orgId, customerId: id },
        data: { reference: '[Redacted]' },
      });

      if (phonesToScrub.length > 0) {
        await tx.unmatchedConsentLead.deleteMany({
          where: { orgId: ctx.orgId, normalizedPhone: { in: phonesToScrub } },
        });
      }

      await tx.consentLog.create({
        data: {
          orgId: ctx.orgId,
          customerId: id,
          status: 'revoked',
          source: 'dpdp_erasure',
          recordedById: ctx.staffUserId,
          note: 'Customer personal details anonymized under DPDP data rights',
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'dpdp.anonymized',
          objectType: 'customer',
          objectId: id,
        },
      });
    });

    return NextResponse.json({ ok: true, anonymizedAt: now.toISOString() });
  } catch (err) {
    return handleApiError(err);
  }
}
