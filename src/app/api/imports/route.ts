import { NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET() {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const prisma = getPrisma();

    const imports = await prisma.importBatch.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: {
        createdBy: { select: { name: true } },
        undoneBy: { select: { name: true } },
      },
    });

    return NextResponse.json({ imports });
  } catch (err) {
    return handleApiError(err);
  }
}
