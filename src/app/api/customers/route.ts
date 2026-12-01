import { NextRequest, NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireStaffContext();
    const prisma = getPrisma();

    const search = req.nextUrl.searchParams.get('q')?.trim();
    const consentFilter = req.nextUrl.searchParams.get('consentStatus')?.trim();
    const unconsentedOnly = req.nextUrl.searchParams.get('unconsentedOnly') === 'true';

    const customers = await prisma.customer.findMany({
      where: {
        ...customerScopeWhere(ctx),
        ...(unconsentedOnly
          ? { consentStatus: 'unknown', optOut: false }
          : consentFilter
            ? { consentStatus: consentFilter }
            : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { area: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        salesman: { select: { id: true, name: true } },
        invoices: {
          where: { status: { in: ['open', 'partly_paid', 'disputed'] } },
          select: { id: true, balance: true, dueDate: true, status: true },
        },
      },
    });

    const todayUtcMs = Date.now();
    const enriched = customers.map((c) => {
      let totalBalance = 0;
      let overdueBalance = 0;
      let maxDaysLate = 0;

      for (const inv of c.invoices) {
        const bal = Number(inv.balance);
        totalBalance += bal;
        const daysLate = Math.floor((todayUtcMs - inv.dueDate.getTime()) / 86_400_000);
        if (daysLate > 0 && bal > 0) {
          overdueBalance += bal;
          if (daysLate > maxDaysLate) maxDaysLate = daysLate;
        }
      }

      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        normalizedPhone: c.normalizedPhone,
        altPhone: c.altPhone,
        area: c.area,
        language: c.language,
        salesmanName: c.salesman?.name ?? null,
        optOut: c.optOut,
        disputeFlag: c.disputeFlag,
        keyCustomer: c.keyCustomer,
        consentStatus: c.consentStatus,
        consentDate: c.consentDate,
        consentSource: c.consentSource,
        openInvoiceCount: c.invoices.length,
        totalBalance,
        overdueBalance,
        maxDaysLate,
      };
    });

    enriched.sort((a, b) => b.totalBalance - a.totalBalance);

    return NextResponse.json({
      role: ctx.role,
      customers: enriched,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
