import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

const PauseSchema = z.object({
  paused: z.boolean(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const body = PauseSchema.parse(await req.json());
    const prisma = getPrisma();

    await prisma.$transaction([
      prisma.organization.update({
        where: { id: ctx.orgId },
        data: { paused: body.paused },
      }),
      prisma.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: body.paused ? 'org.paused' : 'org.resumed',
          objectType: 'organization',
          objectId: ctx.orgId,
        },
      }),
    ]);

    return NextResponse.json({ ok: true, paused: body.paused });
  } catch (err) {
    return handleApiError(err);
  }
}
