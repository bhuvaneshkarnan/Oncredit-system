import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const ConsentActionSchema = z.object({
  status: z.enum(['consented', 'revoked']).default('consented'),
  source: z
    .enum(['salesman_tap', 'order_form', 'invoice_terms', 'qr_link', 'staff_revoked'])
    .default('salesman_tap'),
  note: z.string().max(400).optional(),
});

/**
 * PRD Section 4.14: Salesman 1-tap 'Consent given' after verbal confirmation, or immediate revocation.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const body = ConsentActionSchema.parse(await req.json());
    const prisma = getPrisma();

    const customer = await prisma.customer.findFirst({
      where: { id, ...customerScopeWhere(ctx) },
      select: { id: true, name: true },
    });
    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customer.id },
        data: {
          consentStatus: body.status,
          consentDate: now,
          consentSource: body.source,
          optOut: body.status === 'revoked',
        },
      });

      await tx.consentLog.create({
        data: {
          orgId: ctx.orgId,
          customerId: customer.id,
          status: body.status,
          source: body.source,
          recordedById: ctx.staffUserId,
          note:
            body.note?.trim() ||
            (body.status === 'consented'
              ? 'Customer agreed to receive WhatsApp payment reminders & statements'
              : 'Consent revoked via staff action'),
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: `consent.${body.status}`,
          objectType: 'customer',
          objectId: customer.id,
          metadata: { source: body.source },
        },
      });
    });

    return NextResponse.json({
      ok: true,
      customerId: customer.id,
      consentStatus: body.status,
      consentDate: now.toISOString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
