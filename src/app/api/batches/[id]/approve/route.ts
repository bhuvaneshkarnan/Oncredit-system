import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const { id } = await context.params;
    const prisma = getPrisma();

    const batch = await prisma.sendBatch.findFirst({
      where: { id, orgId: ctx.orgId },
    });
    if (!batch) {
      throw new ApiHttpError(404, 'Send batch not found.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.sendBatch.update({
        where: { id },
        data: {
          status: 'approved',
          approvedById: ctx.staffUserId,
          approvedAt: new Date(),
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'batch.approved',
          objectType: 'send_batch',
          objectId: id,
          metadata: { sendDate: batch.sendDate.toISOString().slice(0, 10) },
        },
      });

      return b;
    });

    return NextResponse.json({ ok: true, status: updated.status, approvedAt: updated.approvedAt });
  } catch (err) {
    return handleApiError(err);
  }
}
