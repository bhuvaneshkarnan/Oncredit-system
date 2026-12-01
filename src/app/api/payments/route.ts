import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordCustomerPayment } from '@/lib/payments/payment-service';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

const CreatePaymentSchema = z.object({
  customerId: z.string().uuid(),
  invoiceId: z.string().uuid().optional().nullable(),
  amount: z.number().positive(),
  mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer', 'credit_note']),
  reference: z.string().max(120).optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext();
    const body = CreatePaymentSchema.parse(await req.json());
    const prisma = getPrisma();

    // Salesman can record payment only if enabled in org settings (PRD Section 5)
    if (ctx.role === 'salesman') {
      const org = await prisma.organization.findUnique({
        where: { id: ctx.orgId },
        select: { settings: true },
      });
      const allowed = Boolean((org?.settings as Record<string, unknown> | null)?.salesmanCanRecordPayment);
      if (!allowed) {
        throw new ApiHttpError(403, 'Owner must enable "Salesman can record payments" in Settings.');
      }
    }

    const customer = await prisma.customer.findFirst({
      where: { id: body.customerId, ...customerScopeWhere(ctx) },
      select: { id: true },
    });
    if (!customer) {
      throw new ApiHttpError(404, 'Customer not found or outside your assigned accounts.');
    }

    const result = await recordCustomerPayment({
      orgId: ctx.orgId,
      customerId: body.customerId,
      invoiceId: body.invoiceId ?? null,
      amount: body.amount,
      mode: body.mode,
      reference: body.reference ?? null,
      date: body.date ? new Date(`${body.date}T00:00:00.000Z`) : new Date(),
      enteredById: ctx.staffUserId,
      viaLink: false,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
