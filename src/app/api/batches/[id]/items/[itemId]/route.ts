import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const ToggleSchema = z.object({
  excluded: z.boolean(),
  excludeReason: z.string().max(200).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const { id, itemId } = await context.params;
    const body = ToggleSchema.parse(await req.json());
    const prisma = getPrisma();

    const item = await prisma.sendBatchItem.findFirst({
      where: { id: itemId, batchId: id, orgId: ctx.orgId },
    });
    if (!item) {
      throw new ApiHttpError(404, 'Batch item not found.');
    }

    const updated = await prisma.sendBatchItem.update({
      where: { id: itemId },
      data: {
        excluded: body.excluded,
        excludeReason: body.excluded ? body.excludeReason ?? 'Excluded in approval review' : null,
      },
    });

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
