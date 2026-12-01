import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const UpdateCustomerSchema = z.object({
  language: z.enum(['en', 'ta']).optional(),
  area: z.string().max(100).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  altPhone: z.string().max(30).nullable().optional(),
  disputeFlag: z.boolean().optional(),
  keyCustomer: z.boolean().optional(),
  optOut: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const prisma = getPrisma();

    const customer = await prisma.customer.findFirst({
      where: {
        id,
        ...customerScopeWhere(ctx),
      },
      include: {
        salesman: { select: { id: true, name: true, phone: true } },
        invoices: { orderBy: { dueDate: 'asc' } },
        payments: { orderBy: { date: 'desc' }, include: { enteredBy: { select: { name: true } } } },
        promises: { orderBy: { createdAt: 'desc' } },
        messages: { orderBy: { createdAt: 'desc' }, take: 50 },
        consentLogs: {
          orderBy: { createdAt: 'desc' },
          include: { recordedBy: { select: { name: true } } },
        },
        tasksAlerts: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    return NextResponse.json({
      customer: {
        ...customer,
        invoices: customer.invoices.map((i) => ({
          ...i,
          amount: Number(i.amount),
          paid: Number(i.paid),
          creditNoteAmount: Number(i.creditNoteAmount),
          balance: Number(i.balance),
        })),
        payments: customer.payments.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
        promises: customer.promises.map((pr) => ({
          ...pr,
          amount: Number(pr.amount),
        })),
        messages: customer.messages.map((m) => ({
          ...m,
          costInr: Number(m.costInr),
        })),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const body = UpdateCustomerSchema.parse(await req.json());
    const prisma = getPrisma();

    const existing = await prisma.customer.findFirst({
      where: { id, ...customerScopeWhere(ctx) },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    let normalizedAltPhone: string | null | undefined = undefined;
    if (body.altPhone !== undefined) {
      normalizedAltPhone = body.altPhone ? normalizeIndianPhone(body.altPhone) : null;
      if (body.altPhone && !normalizedAltPhone) {
        throw new ApiHttpError(400, 'Alternate phone must be a valid Indian mobile number.');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const cust = await tx.customer.update({
        where: { id },
        data: {
          ...(body.language !== undefined ? { language: body.language } : {}),
          ...(body.area !== undefined ? { area: body.area } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.altPhone !== undefined ? { altPhone: body.altPhone, normalizedAltPhone } : {}),
          ...(body.disputeFlag !== undefined ? { disputeFlag: body.disputeFlag } : {}),
          ...(body.keyCustomer !== undefined ? { keyCustomer: body.keyCustomer } : {}),
          ...(body.optOut !== undefined
            ? {
                optOut: body.optOut,
                ...(body.optOut ? { consentStatus: 'revoked', consentSource: 'staff_opt_out' } : {}),
              }
            : {}),
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'customer.updated',
          objectType: 'customer',
          objectId: id,
          metadata: JSON.parse(JSON.stringify(body)),
        },
      });

      return cust;
    });

    return NextResponse.json({ ok: true, customer: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
