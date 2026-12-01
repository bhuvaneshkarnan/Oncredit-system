import { getISTDateParts } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { getOrgFreshnessStatus } from '@/lib/reminders/engine';
import { customerScopeWhere, type TenantStaffContext } from '@/lib/tenant-context';

export interface ChaseTodayItem {
  customerId: string;
  name: string;
  phone: string | null;
  normalizedPhone: string | null;
  area: string | null;
  salesmanId: string | null;
  salesmanName: string | null;
  consentStatus: string;
  disputeFlag: boolean;
  keyCustomer: boolean;
  balance: number;
  maxDaysLate: number;
  openInvoicesCount: number;
  lastReminderAt: string | null;
  lastPromise: {
    promisedDate: string;
    amount: number;
    status: string;
  } | null;
  brokenPromiseCount: number;
  openTasks: Array<{ id: string; type: string; note: string | null }>;
  priorityScore: number;
}

/**
 * PRD Section 4.8: amount x days late, +extra for broken promises, minus for promises due later.
 */
export function computeChasePriorityScore(input: {
  balance: number;
  maxDaysLate: number;
  brokenPromiseCount: number;
  hasFuturePromise: boolean;
}): number {
  const base = input.balance * Math.max(input.maxDaysLate, 0);
  const brokenBoost = input.brokenPromiseCount * 50_000;
  const futureDiscount = input.hasFuturePromise ? 100_000 : 0;
  return Math.round(base + brokenBoost - futureDiscount);
}

export async function getChaseTodayList(
  ctx: TenantStaffContext,
  filters?: { area?: string; salesmanId?: string },
  now = new Date()
) {
  const prisma = getPrisma();
  const todayIso = getISTDateParts(now).isoDate;
  const todayUtc = new Date(`${todayIso}T00:00:00.000Z`);

  const [freshness, customers, salesmen] = await Promise.all([
    getOrgFreshnessStatus(ctx.orgId, now),
    prisma.customer.findMany({
      where: {
        ...customerScopeWhere(ctx),
        ...(filters?.area ? { area: filters.area } : {}),
        ...(ctx.role !== 'salesman' && filters?.salesmanId
          ? { salesmanId: filters.salesmanId }
          : {}),
        invoices: {
          some: { status: { in: ['open', 'partly_paid'] } },
        },
      },
      include: {
        salesman: { select: { id: true, name: true } },
        invoices: {
          where: { status: { in: ['open', 'partly_paid'] } },
          select: { id: true, balance: true, dueDate: true },
        },
        messages: {
          where: { direction: 'outbound' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
        promises: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        tasksAlerts: {
          where: { status: 'open' },
          select: { id: true, type: true, note: true },
        },
      },
    }),
    prisma.staffUser.findMany({
      where: { orgId: ctx.orgId, active: true, role: { in: ['salesman', 'owner'] } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const areasSet = new Set<string>();
  const items: ChaseTodayItem[] = [];

  for (const c of customers) {
    if (c.area) areasSet.add(c.area);
    const balance = c.invoices.reduce((s, inv) => s + Number(inv.balance), 0);
    if (balance <= 0) continue;

    let maxDaysLate = 0;
    for (const inv of c.invoices) {
      const days = Math.floor((todayUtc.getTime() - inv.dueDate.getTime()) / 86_400_000);
      if (days > maxDaysLate) maxDaysLate = days;
    }

    const brokenCount = c.promises.filter((p) => p.status === 'broken').length;
    const latestPromise = c.promises[0] ?? null;
    const hasFuturePromise = c.promises.some(
      (p) => p.status === 'pending' && p.promisedDate.getTime() > todayUtc.getTime()
    );

    items.push({
      customerId: c.id,
      name: c.name,
      phone: c.phone,
      normalizedPhone: c.normalizedPhone,
      area: c.area,
      salesmanId: c.salesman?.id ?? null,
      salesmanName: c.salesman?.name ?? null,
      consentStatus: c.consentStatus,
      disputeFlag: c.disputeFlag,
      keyCustomer: c.keyCustomer,
      balance,
      maxDaysLate,
      openInvoicesCount: c.invoices.length,
      lastReminderAt: c.messages[0]?.createdAt.toISOString() ?? null,
      lastPromise: latestPromise
        ? {
            promisedDate: latestPromise.promisedDate.toISOString().slice(0, 10),
            amount: Number(latestPromise.amount),
            status: latestPromise.status,
          }
        : null,
      brokenPromiseCount: brokenCount,
      openTasks: c.tasksAlerts,
      priorityScore: computeChasePriorityScore({
        balance,
        maxDaysLate,
        brokenPromiseCount: brokenCount,
        hasFuturePromise,
      }),
    });
  }

  items.sort((a, b) => b.priorityScore - a.priorityScore);

  return {
    role: ctx.role,
    freshness,
    areas: Array.from(areasSet).sort(),
    salesmen,
    items,
  };
}
