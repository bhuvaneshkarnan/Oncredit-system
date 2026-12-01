import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, handleApiError, requireStaffContext } from '@/lib/tenant-context';

/**
 * PRD Section 4.14: DPDP Act data export (profile, invoices, payments, messages, promises, consent history).
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner']);
    const { id } = await context.params;
    const prisma = getPrisma();

    const customer = await prisma.customer.findFirst({
      where: { id, orgId: ctx.orgId },
      include: {
        invoices: { orderBy: { date: 'asc' } },
        payments: { orderBy: { date: 'asc' } },
        promises: { orderBy: { createdAt: 'asc' } },
        messages: { orderBy: { createdAt: 'asc' } },
        consentLogs: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found.');
    }

    await prisma.activityLog.create({
      data: {
        orgId: ctx.orgId,
        actorUserId: ctx.staffUserId,
        actorRole: ctx.role,
        action: 'dpdp.exported',
        objectType: 'customer',
        objectId: customer.id,
      },
    });

    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), customer }, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="dpdp_export_${customer.id}.json"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
