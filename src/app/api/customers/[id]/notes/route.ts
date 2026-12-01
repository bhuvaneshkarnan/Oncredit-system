import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getISTDateParts } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const NoteSchema = z.object({
  note: z.string().min(1).max(500),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const body = NoteSchema.parse(await req.json());
    const prisma = getPrisma();

    const customer = await prisma.customer.findFirst({
      where: { id, ...customerScopeWhere(ctx) },
      select: { id: true, notes: true },
    });
    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    const stamp = getISTDateParts(new Date()).isoDate;
    const entry = `[${stamp} · ${ctx.name}] ${body.note.trim()}`;
    const updatedNotes = customer.notes ? `${entry}\n${customer.notes}` : entry;

    await prisma.$transaction([
      prisma.customer.update({
        where: { id: customer.id },
        data: { notes: updatedNotes.slice(0, 4000) },
      }),
      prisma.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'customer.note_added',
          objectType: 'customer',
          objectId: customer.id,
          metadata: { note: body.note.trim() },
        },
      }),
    ]);

    return NextResponse.json({ ok: true, notes: updatedNotes });
  } catch (err) {
    return handleApiError(err);
  }
}
