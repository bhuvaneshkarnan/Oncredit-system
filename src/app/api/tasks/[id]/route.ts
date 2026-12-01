import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const TaskPatchSchema = z.object({
  status: z.enum(['open', 'resolved']),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const body = TaskPatchSchema.parse(await req.json());
    const prisma = getPrisma();

    const task = await prisma.taskAlert.findFirst({
      where: {
        id,
        orgId: ctx.orgId,
        ...(ctx.role === 'salesman' ? { assignedToId: ctx.staffUserId } : {}),
      },
    });
    if (!task) {
      throw new ApiHttpError(404, 'Task/alert not found.');
    }

    const updated = await prisma.taskAlert.update({
      where: { id },
      data: {
        status: body.status,
        resolvedAt: body.status === 'resolved' ? new Date() : null,
      },
    });

    return NextResponse.json({ ok: true, task: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
