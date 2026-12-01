import { NextResponse } from 'next/server';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';
import { getOptionalStaffContext, getSessionUser } from '@/lib/tenant-context';

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      authenticated: false,
      needsOrgSetup: false,
      databaseConfigured: false,
    });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({
      authenticated: false,
      needsOrgSetup: false,
      databaseConfigured: true,
    });
  }

  const ctx = await getOptionalStaffContext();
  if (!ctx) {
    return NextResponse.json({
      authenticated: true,
      needsOrgSetup: true,
      databaseConfigured: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phoneNumber: (user as { phoneNumber?: string | null }).phoneNumber ?? null,
      },
    });
  }

  const prisma = getPrisma();
  const latestImport = await prisma.importBatch.findFirst({
    where: { orgId: ctx.orgId, undoneAt: null },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const pendingApprovalsCount = await prisma.sendBatch.count({
    where: { orgId: ctx.orgId, status: 'pending_approval' },
  });
  const openAlertsCount = await prisma.taskAlert.count({
    where: { orgId: ctx.orgId, status: 'open' },
  });

  return NextResponse.json({
    authenticated: true,
    needsOrgSetup: false,
    databaseConfigured: true,
    staff: {
      id: ctx.staffUserId,
      name: ctx.name,
      role: ctx.role,
    },
    organization: {
      id: ctx.orgId,
      name: ctx.orgName,
      whatsappNumber: ctx.whatsappNumber,
      staleLimitDays: ctx.staleLimitDays,
      lastImportAt: latestImport?.createdAt ?? null,
    },
    badges: {
      pendingApprovalsCount,
      openAlertsCount,
    },
  });
}
