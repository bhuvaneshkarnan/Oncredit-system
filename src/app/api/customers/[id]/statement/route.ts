import { NextRequest, NextResponse } from 'next/server';
import { getISTDateParts } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { generateCustomerStatementPdf } from '@/lib/reports/statement-pdf';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const prisma = getPrisma();

    const [org, customer] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: ctx.orgId },
        select: { name: true, whatsappNumber: true, ownerPhone: true, upiId: true },
      }),
      prisma.customer.findFirst({
        where: { id, ...customerScopeWhere(ctx) },
        include: {
          invoices: {
            where: { status: { in: ['open', 'partly_paid', 'disputed'] } },
            orderBy: { dueDate: 'asc' },
          },
          payments: {
            orderBy: { date: 'desc' },
            take: 15,
          },
        },
      }),
    ]);

    if (!customer || !org) {
      throw new ApiHttpError(404, 'Customer not found.');
    }

    const pdf = await generateCustomerStatementPdf({
      orgName: org.name,
      orgPhone: org.whatsappNumber ?? org.ownerPhone,
      orgUpiId: org.upiId,
      customerName: customer.name,
      customerPhone: customer.normalizedPhone ?? customer.phone,
      customerArea: customer.area,
      language: customer.language === 'ta' ? 'ta' : 'en',
      asOfDate: getISTDateParts(new Date()).isoDate,
      openInvoices: customer.invoices.map((i) => ({
        number: i.number,
        date: i.date.toISOString().slice(0, 10),
        dueDate: i.dueDate.toISOString().slice(0, 10),
        amount: Number(i.amount),
        paid: Number(i.paid),
        balance: Number(i.balance),
        status: i.status,
      })),
      recentPayments: customer.payments.map((p) => ({
        date: p.date.toISOString().slice(0, 10),
        mode: p.mode,
        reference: p.reference,
        amount: Number(p.amount),
      })),
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="statement_${customer.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
