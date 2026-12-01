import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const PromiseSchema = z.object({
  customerId: z.string().uuid(),
  promisedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().nonnegative(),
  note: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext();
    const body = PromiseSchema.parse(await req.json());
    const prisma = getPrisma();

    const customer = await prisma.customer.findFirst({
      where: { id: body.customerId, ...customerScopeWhere(ctx) },
      include: {
        invoices: {
          where: { status: { in: ['open', 'partly_paid'] } },
          select: { id: true, balance: true },
        },
      },
    });
    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    const totalOpen = customer.invoices.reduce((s, i) => s + Number(i.balance), 0);
    const promisedAmt = body.amount > 0 ? body.amount : totalOpen;

    const promise = await prisma.$transaction(async (tx) => {
      const p = await tx.promiseToPay.create({
        data: {
          orgId: ctx.orgId,
          customerId: customer.id,
          invoiceIds: customer.invoices.map((i) => i.id),
          promisedDate: new Date(`${body.promisedDate}T00:00:00.000Z`),
          amount: promisedAmt,
          source: 'manual',
          status: 'pending',
          note: body.note?.trim() || null,
          createdById: ctx.staffUserId,
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'promise.logged',
          objectType: 'promise',
          objectId: p.id,
          metadata: { customerId: customer.id, promisedDate: body.promisedDate, amount: promisedAmt },
        },
      });
      return p;
    });

    return NextResponse.json({ ok: true, promiseId: promise.id });
  } catch (err) {
    return handleApiError(err);
  }
}
