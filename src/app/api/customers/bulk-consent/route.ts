import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

const BulkConsentSchema = z.object({
  customerIds: z.array(z.string().uuid()).min(1).max(500),
  sourceNote: z.string().min(3).max(300),
});

/**
 * PRD Section 4.14: Owner confirms bulk consent obtained via order forms / invoice terms.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const body = BulkConsentSchema.parse(await req.json());
    const prisma = getPrisma();
    const now = new Date();

    const validCustomers = await prisma.customer.findMany({
      where: {
        orgId: ctx.orgId,
        id: { in: body.customerIds },
        optOut: false,
      },
      select: { id: true },
    });

    if (validCustomers.length === 0) {
      return NextResponse.json({ ok: true, updated: 0 });
    }

    const ids = validCustomers.map((c) => c.id);

    await prisma.$transaction(async (tx) => {
      await tx.customer.updateMany({
        where: { id: { in: ids }, orgId: ctx.orgId },
        data: {
          consentStatus: 'consented',
          consentDate: now,
          consentSource: 'bulk_upload_owner_confirmed',
        },
      });

      await tx.consentLog.createMany({
        data: ids.map((customerId) => ({
          orgId: ctx.orgId,
          customerId,
          status: 'consented',
          source: 'bulk_upload_owner_confirmed',
          recordedById: ctx.staffUserId,
          note: body.sourceNote,
        })),
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'consent.bulk_confirmed',
          objectType: 'organization',
          objectId: ctx.orgId,
          metadata: { count: ids.length, sourceNote: body.sourceNote },
        },
      });
    });

    return NextResponse.json({ ok: true, updated: ids.length });
  } catch (err) {
    return handleApiError(err);
  }
}
