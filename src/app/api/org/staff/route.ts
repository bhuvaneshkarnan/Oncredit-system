import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const CreateStaffSchema = z.object({
  name: z.string().min(2).max(100),
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal('')),
  role: z.enum(['accountant', 'salesman']),
});

export async function GET() {
  try {
    const ctx = await requireStaffContext(['owner']);
    const prisma = getPrisma();
    const staff = await prisma.staffUser.findMany({
      where: { orgId: ctx.orgId },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return NextResponse.json({ staff });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const body = CreateStaffSchema.parse(await req.json());
    const normalizedPhone = normalizeIndianPhone(body.phone);
    if (!normalizedPhone) {
      throw new ApiHttpError(400, 'Enter a valid 10-digit Indian mobile number.');
    }

    const prisma = getPrisma();
    const member = await prisma.$transaction(async (tx) => {
      const created = await tx.staffUser.upsert({
        where: {
          orgId_normalizedPhone: {
            orgId: ctx.orgId,
            normalizedPhone,
          },
        },
        update: {
          name: body.name.trim(),
          phone: body.phone.trim(),
          email: body.email ? body.email.trim() : null,
          role: body.role,
          active: true,
        },
        create: {
          orgId: ctx.orgId,
          name: body.name.trim(),
          phone: body.phone.trim(),
          normalizedPhone,
          email: body.email ? body.email.trim() : null,
          role: body.role,
          active: true,
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'staff.invited',
          objectType: 'staff_user',
          objectId: created.id,
          metadata: { role: body.role, normalizedPhone },
        },
      });
      return created;
    });

    return NextResponse.json({ ok: true, member });
  } catch (err) {
    return handleApiError(err);
  }
}
