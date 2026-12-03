import ExcelJS from 'exceljs';
import { decryptSecret } from '@/lib/crypto';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { formatINR, getISTDateParts } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { computeBaselineMetrics, getOrgFreshnessStatus } from '@/lib/reminders/engine';

export interface ReminderAttributionInput {
  payments: Array<{
    id: string;
    customerId: string;
    amount: number;
    date: Date;
    mode: string;
    viaLink: boolean;
  }>;
  deliveredReminders: Array<{
    customerId: string;
    sentAt: Date;
  }>;
}

/**
 * PRD Section 4.9: "Paid within 7 days of a reminder" — counts each qualifying payment AT MOST ONCE.
 */
export function computePaidWithin7Days(input: ReminderAttributionInput): {
  amount: number;
  count: number;
} {
  const remindersByCustomer = new Map<string, Date[]>();
  for (const r of input.deliveredReminders) {
    const arr = remindersByCustomer.get(r.customerId) ?? [];
    arr.push(r.sentAt);
    remindersByCustomer.set(r.customerId, arr);
  }

  let totalAmount = 0;
  let count = 0;
  const sevenDaysMs = 7 * 86_400_000;

  for (const p of input.payments) {
    if (p.mode === 'credit_note') continue;
    if (p.viaLink) {
      totalAmount += p.amount;
      count += 1;
      continue;
    }

    const dates = remindersByCustomer.get(p.customerId) ?? [];
    const pEndMs = p.date.getTime() + 86_399_999;
    const matched = dates.some((remDate) => {
      const diff = pEndMs - remDate.getTime();
      return diff >= 0 && diff <= sevenDaysMs;
    });

    if (matched) {
      totalAmount += p.amount;
      count += 1;
    }
  }

  return { amount: Number(totalAmount.toFixed(2)), count };
}

export interface AgeingBucketRow {
  bucket: '0-30' | '31-60' | '61-90' | '90+';
  amount: number;
  customersCount: number;
}

export async function getOwnerDashboardMetrics(
  orgId: string,
  range?: { from?: string; to?: string },
  now = new Date()
) {
  const prisma = getPrisma();
  const istToday = getISTDateParts(now);
  const monthStartIso = `${istToday.year}-${String(istToday.month).padStart(2, '0')}-01`;

  const fromDate = new Date(`${range?.from || monthStartIso}T00:00:00.000Z`);
  const toDate = new Date(`${range?.to || istToday.isoDate}T23:59:59.999Z`);
  const todayUtc = new Date(`${istToday.isoDate}T00:00:00.000Z`);
  const yesterdayUtc = new Date(todayUtc.getTime() - 86_400_000);
  const weekAgoUtc = new Date(todayUtc.getTime() - 7 * 86_400_000);
  const sevenDaysBeforeFrom = new Date(fromDate.getTime() - 7 * 86_400_000);

  // Run sequentially to avoid connection pool stampedes on serverless / PGlite pools
  const freshness = await getOrgFreshnessStatus(orgId, now);
  const baseline = await prisma.baselineSnapshot.findUnique({ where: { orgId } });
  const customers = await prisma.customer.findMany({
    where: { orgId },
    select: { id: true, name: true, salesmanId: true, consentStatus: true },
  });
  const openInvoices = await prisma.invoice.findMany({
    where: { orgId, status: { in: ['open', 'partly_paid', 'disputed'] } },
    include: {
      customer: {
        select: { id: true, name: true, salesmanId: true, phone: true, normalizedPhone: true },
      },
    },
  });
  const periodPayments = await prisma.payment.findMany({
    where: { orgId, date: { gte: fromDate, lte: toDate } },
    select: { id: true, customerId: true, amount: true, date: true, mode: true, viaLink: true },
  });
  const yesterdayPayments = await prisma.payment.findMany({
    where: { orgId, date: { gte: yesterdayUtc, lt: todayUtc }, mode: { not: 'credit_note' } },
    select: { amount: true },
  });
  const deliveredReminders = await prisma.message.findMany({
    where: {
      orgId,
      direction: 'outbound',
      customerId: { not: null },
      status: { in: ['sent', 'delivered', 'read'] },
      createdAt: { gte: sevenDaysBeforeFrom, lte: toDate },
    },
    select: { customerId: true, deliveredAt: true, sentAt: true, createdAt: true },
  });
  const allPromises = await prisma.promiseToPay.findMany({
    where: { orgId },
    include: { customer: { select: { salesmanId: true } } },
  });
  const staffList = await prisma.staffUser.findMany({
    where: { orgId, active: true, role: { in: ['salesman', 'owner'] } },
    select: { id: true, name: true, role: true },
  });
  const monthMessages = await prisma.message.findMany({
    where: { orgId, direction: 'outbound', createdAt: { gte: fromDate, lte: toDate } },
    select: { category: true, costInr: true, status: true },
  });

  const endDayUtc = new Date(`${(range?.to || istToday.isoDate)}T00:00:00.000Z`);
  const sevenDayStartUtc = new Date(endDayUtc.getTime() - 6 * 86_400_000);
  const sevenDayPayments = await prisma.payment.findMany({
    where: {
      orgId,
      date: { gte: sevenDayStartUtc, lte: toDate },
      mode: { not: 'credit_note' },
    },
    select: { amount: true, date: true },
  });
  const latestPayments = await prisma.payment.findMany({
    where: { orgId },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 6,
    include: {
      customer: { select: { id: true, name: true } },
      invoice: { select: { number: true } },
    },
  });

  // Outstanding & Ageing Buckets
  let totalOutstanding = 0;
  const bucketMap: Record<AgeingBucketRow['bucket'], { amount: number; customers: Set<string> }> = {
    '0-30': { amount: 0, customers: new Set() },
    '31-60': { amount: 0, customers: new Set() },
    '61-90': { amount: 0, customers: new Set() },
    '90+': { amount: 0, customers: new Set() },
  };
  const overdueByCustomer = new Map<
    string,
    {
      customerId: string;
      name: string;
      phone: string | null;
      normalizedPhone: string | null;
      overdueAmount: number;
      maxDaysLate: number;
      salesmanId: string | null;
      latestDueDate: Date;
    }
  >();
  const outstandingByCustomer = new Map<string, number>();

  for (const inv of openInvoices) {
    const bal = Number(inv.balance);
    if (bal <= 0) continue;
    totalOutstanding += bal;
    outstandingByCustomer.set(inv.customerId, (outstandingByCustomer.get(inv.customerId) ?? 0) + bal);

    const daysLate = Math.floor((todayUtc.getTime() - inv.dueDate.getTime()) / 86_400_000);
    const bucket: AgeingBucketRow['bucket'] =
      daysLate <= 30 ? '0-30' : daysLate <= 60 ? '31-60' : daysLate <= 90 ? '61-90' : '90+';
    bucketMap[bucket].amount += bal;
    bucketMap[bucket].customers.add(inv.customerId);

    if (daysLate > 0) {
      const cur = overdueByCustomer.get(inv.customerId) ?? {
        customerId: inv.customerId,
        name: inv.customer.name,
        phone: inv.customer.phone,
        normalizedPhone: inv.customer.normalizedPhone,
        overdueAmount: 0,
        maxDaysLate: 0,
        salesmanId: inv.customer.salesmanId,
        latestDueDate: inv.dueDate,
      };
      cur.overdueAmount += bal;
      if (daysLate > cur.maxDaysLate) cur.maxDaysLate = daysLate;
      if (inv.dueDate > cur.latestDueDate) cur.latestDueDate = inv.dueDate;
      overdueByCustomer.set(inv.customerId, cur);
    }
  }

  const ageingBuckets: AgeingBucketRow[] = (['0-30', '31-60', '61-90', '90+'] as const).map((b) => ({
    bucket: b,
    amount: Number(bucketMap[b].amount.toFixed(2)),
    customersCount: bucketMap[b].customers.size,
  }));

  const currentOverdueMetrics = computeBaselineMetrics(
    openInvoices.map((i) => ({ customerId: i.customerId, balance: Number(i.balance), dueDate: i.dueDate })),
    todayUtc
  );

  const collectedInPeriod = periodPayments
    .filter((p) => p.mode !== 'credit_note')
    .reduce((s, p) => s + Number(p.amount), 0);
  const collectedYesterday = yesterdayPayments.reduce((s, p) => s + Number(p.amount), 0);

  const paidWithin7Days = computePaidWithin7Days({
    payments: periodPayments.map((p) => ({
      id: p.id,
      customerId: p.customerId,
      amount: Number(p.amount),
      date: p.date,
      mode: p.mode,
      viaLink: p.viaLink,
    })),
    deliveredReminders: deliveredReminders
      .filter((r) => r.customerId)
      .map((r) => ({
        customerId: r.customerId!,
        sentAt: r.deliveredAt ?? r.sentAt ?? r.createdAt,
      })),
  });

  const top10Overdue = Array.from(overdueByCustomer.values())
    .sort((a, b) => b.overdueAmount - a.overdueAmount)
    .slice(0, 10);

  const promisesDueToday = allPromises.filter(
    (p) => p.status === 'pending' && p.promisedDate.toISOString().slice(0, 10) === istToday.isoDate
  );
  const brokenPromisesThisWeek = allPromises.filter(
    (p) => p.status === 'broken' && p.evaluatedAt && p.evaluatedAt >= weekAgoUtc
  );

  // Salesman-wise scorecard
  const customerSalesmanMap = new Map(customers.map((c) => [c.id, c.salesmanId]));
  const salesmanScorecard = staffList.map((staff) => {
    const assignedIds = customers.filter((c) => c.salesmanId === staff.id).map((c) => c.id);
    const assignedSet = new Set(assignedIds);
    const amountOutstanding = assignedIds.reduce(
      (s, id) => s + (outstandingByCustomer.get(id) ?? 0),
      0
    );
    const amountCollected = periodPayments
      .filter((p) => p.mode !== 'credit_note' && assignedSet.has(p.customerId))
      .reduce((s, p) => s + Number(p.amount), 0);

    const salesmanPromises = allPromises.filter(
      (p) => (p.customer.salesmanId ?? customerSalesmanMap.get(p.customerId)) === staff.id
    );
    const kept = salesmanPromises.filter((p) => p.status === 'kept').length;
    const evaluated = salesmanPromises.filter((p) => ['kept', 'broken'].includes(p.status)).length;
    const promisesKeptPct = evaluated > 0 ? Math.round((kept / evaluated) * 100) : null;

    return {
      salesmanId: staff.id,
      name: staff.name,
      role: staff.role,
      customersAssigned: assignedIds.length,
      amountOutstanding: Number(amountOutstanding.toFixed(2)),
      amountCollected: Number(amountCollected.toFixed(2)),
      promisesKeptPct,
    };
  });

  // Message cost summary
  let utilityCost = 0;
  let marketingCost = 0;
  let deliveredCount = 0;
  for (const m of monthMessages) {
    if (['delivered', 'read'].includes(m.status)) deliveredCount += 1;
    const c = Number(m.costInr);
    if ((m.category ?? '').toLowerCase() === 'marketing') marketingCost += c;
    else utilityCost += c;
  }

  // Daily 7-day collection series for the hero emerald chart
  const dailyMap = new Map<string, number>();
  for (const p of sevenDayPayments) {
    const iso = p.date.toISOString().slice(0, 10);
    dailyMap.set(iso, (dailyMap.get(iso) ?? 0) + Number(p.amount));
  }
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dailyCollections = Array.from({ length: 7 }, (_, idx) => {
    const dt = new Date(sevenDayStartUtc.getTime() + idx * 86_400_000);
    const isoDate = dt.toISOString().slice(0, 10);
    const label = `${dt.getUTCDate()} ${monthNames[dt.getUTCMonth()]}`;
    const amount = Number((dailyMap.get(isoDate) ?? 0).toFixed(2));
    return { isoDate, label, amount };
  });

  // Recent Activity (Payments + Overdue highlights)
  const recentActivity = latestPayments.map((p) => ({
    id: p.id,
    customerId: p.customerId,
    title: p.customer.name,
    subtitle:
      p.mode === 'credit_note'
        ? `Credit Note${p.invoice ? ` · ${p.invoice.number}` : ''}`
        : `${p.viaLink ? 'Payment Link' : p.mode.toUpperCase()} Received${p.invoice ? ` · ${p.invoice.number}` : ''}`,
    amount: Number(p.amount),
    kind: (p.mode === 'credit_note' ? 'credit_note' : 'payment') as 'payment' | 'credit_note',
    dateIso: p.date.toISOString().slice(0, 10),
  }));

  // Overdue / Promise party rows for bottom-right table
  const latestPromiseByCustomer = new Map<string, { status: string; promisedDate: Date }>();
  for (const p of allPromises) {
    const existing = latestPromiseByCustomer.get(p.customerId);
    if (!existing || p.promisedDate > existing.promisedDate) {
      latestPromiseByCustomer.set(p.customerId, { status: p.status, promisedDate: p.promisedDate });
    }
  }
  const partyLedgerRows = top10Overdue.map((c) => {
    const promise = latestPromiseByCustomer.get(c.customerId);
    let status: 'Completed' | 'In progress' | 'Broken' = 'In progress';
    if (promise?.status === 'kept') status = 'Completed';
    else if (promise?.status === 'broken' || c.maxDaysLate > 60) status = 'Broken';

    const due = c.latestDueDate;
    return {
      customerId: c.customerId,
      name: c.name,
      phone: c.normalizedPhone ? `+${c.normalizedPhone}` : c.phone,
      status,
      daysLate: c.maxDaysLate,
      dateIso: due.toISOString().slice(0, 10),
      amount: Number(c.overdueAmount.toFixed(2)),
    };
  });

  return {
    period: {
      from: fromDate.toISOString().slice(0, 10),
      to: toDate.toISOString().slice(0, 10),
    },
    freshness,
    kpis: {
      totalOutstanding: Number(totalOutstanding.toFixed(2)),
      totalOverdue: currentOverdueMetrics.totalOverdue,
      overdueCustomers: currentOverdueMetrics.overdueCustomers,
      avgDaysLate: currentOverdueMetrics.avgDaysLate,
      collectedInPeriod: Number(collectedInPeriod.toFixed(2)),
      collectedYesterday: Number(collectedYesterday.toFixed(2)),
      paidWithin7Days,
      promisesDueTodayCount: promisesDueToday.length,
      promisesDueTodayAmount: promisesDueToday.reduce((s, p) => s + Number(p.amount), 0),
      brokenPromisesThisWeekCount: brokenPromisesThisWeek.length,
    },
    baseline: baseline
      ? {
          takenAt: baseline.takenAt.toISOString(),
          totalOverdue: Number(baseline.totalOverdue),
          overdueCustomers: baseline.overdueCustomers,
          avgDaysLate: Number(baseline.avgDaysLate),
        }
      : null,
    ageingBuckets,
    top10Overdue: top10Overdue.map(({ customerId, name, overdueAmount, maxDaysLate }) => ({
      customerId,
      name,
      overdueAmount,
      maxDaysLate,
    })),
    salesmanScorecard,
    messaging: {
      deliveredCount,
      utilityCostInr: Number(utilityCost.toFixed(2)),
      marketingCostInr: Number(marketingCost.toFixed(2)),
      totalCostInr: Number((utilityCost + marketingCost).toFixed(2)),
    },
    dailyCollections,
    recentActivity,
    partyLedgerRows,
  };
}

export async function generateDashboardExcelBuffer(
  orgId: string,
  range?: { from?: string; to?: string }
): Promise<Buffer> {
  const prisma = getPrisma();
  const metrics = await getOwnerDashboardMetrics(orgId, range);
  const openInvoices = await prisma.invoice.findMany({
    where: { orgId, status: { in: ['open', 'partly_paid', 'disputed'] } },
    include: { customer: { select: { name: true, normalizedPhone: true, area: true } } },
    orderBy: { dueDate: 'asc' },
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bold Labs OnCredit';

  const summarySheet = wb.addWorksheet('Summary');
  summarySheet.addRow(['Metric', 'Value']);
  summarySheet.addRow(['Period', `${metrics.period.from} to ${metrics.period.to}`]);
  summarySheet.addRow(['Total Outstanding (INR)', metrics.kpis.totalOutstanding]);
  summarySheet.addRow(['Total Overdue (INR)', metrics.kpis.totalOverdue]);
  summarySheet.addRow(['Collected in Period (INR)', metrics.kpis.collectedInPeriod]);
  summarySheet.addRow(['Paid Within 7 Days of Reminder (INR)', metrics.kpis.paidWithin7Days.amount]);
  summarySheet.addRow(['WhatsApp Cost in Period (INR)', metrics.messaging.totalCostInr]);

  const ageingSheet = wb.addWorksheet('Ageing Buckets');
  ageingSheet.addRow(['Bucket (Days)', 'Customers', 'Amount (INR)']);
  for (const b of metrics.ageingBuckets) {
    ageingSheet.addRow([b.bucket, b.customersCount, b.amount]);
  }

  const teamSheet = wb.addWorksheet('Salesman Scorecard');
  teamSheet.addRow(['Salesman', 'Assigned Customers', 'Outstanding (INR)', 'Collected (INR)', 'Promises Kept %']);
  for (const s of metrics.salesmanScorecard) {
    teamSheet.addRow([
      s.name,
      s.customersAssigned,
      s.amountOutstanding,
      s.amountCollected,
      s.promisesKeptPct ?? 'N/A',
    ]);
  }

  const invSheet = wb.addWorksheet('Open Invoices');
  invSheet.addRow(['Customer', 'Phone', 'Area', 'Invoice No', 'FY', 'Due Date', 'Balance (INR)', 'Status']);
  for (const inv of openInvoices) {
    invSheet.addRow([
      inv.customer.name,
      inv.customer.normalizedPhone ?? '',
      inv.customer.area ?? '',
      inv.number,
      inv.fiscalYear,
      inv.dueDate.toISOString().slice(0, 10),
      Number(inv.balance),
      inv.status,
    ]);
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function resolveOwnerWhatsAppTarget(orgId: string) {
  const prisma = getPrisma();
  const [org, secret] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true, ownerPhone: true, phoneNumberId: true },
    }),
    prisma.organizationSecret.findUnique({
      where: { orgId },
      select: { metaAccessTokenEnc: true },
    }),
  ]);
  if (!org?.phoneNumberId || !org.ownerPhone) return null;

  const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
  const token =
    secret?.metaAccessTokenEnc && encKey
      ? decryptSecret(secret.metaAccessTokenEnc, encKey)
      : process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;
  if (!token) return null;

  return {
    orgName: org.name,
    ownerPhone: org.ownerPhone.replace(/\D/g, ''),
    phoneNumberId: org.phoneNumberId,
    accessToken: token,
  };
}

export async function sendDailyOwnerSummary(orgId: string) {
  const target = await resolveOwnerWhatsAppTarget(orgId);
  if (!target) return { ok: false, reason: 'whatsapp_not_configured' };

  const metrics = await getOwnerDashboardMetrics(orgId);
  const stalePrefix =
    metrics.freshness.isStale && metrics.freshness.daysSinceImport !== null
      ? `Data is ${metrics.freshness.daysSinceImport} days old - please upload the latest outstanding. `
      : '';
  const top = metrics.top10Overdue[0];
  const topText = top
    ? `${top.name} Rs. ${formatINR(top.overdueAmount, false)} (${top.maxDaysLate} days)`
    : 'None';

  const res = await defaultWhatsAppChannel.sendTemplate({
    phoneNumberId: target.phoneNumberId,
    accessToken: target.accessToken,
    to: target.ownerPhone,
    templateName: 'boldlabs_owner_daily_summary',
    languageCode: 'en',
    components: [
      {
        type: 'body',
        parameters: [
          { type: 'text', text: stalePrefix },
          { type: 'text', text: target.orgName },
          { type: 'text', text: formatINR(metrics.kpis.collectedYesterday, false) },
          { type: 'text', text: formatINR(metrics.kpis.totalOutstanding, false) },
          { type: 'text', text: formatINR(metrics.kpis.totalOverdue, false) },
          {
            type: 'text',
            text: `${metrics.kpis.promisesDueTodayCount} customers (Rs. ${formatINR(
              metrics.kpis.promisesDueTodayAmount,
              false
            )})`,
          },
          { type: 'text', text: String(metrics.kpis.brokenPromisesThisWeekCount) },
          { type: 'text', text: topText },
        ],
      },
      {
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: 'dashboard' }],
      },
    ],
  });

  return { ok: true, providerMessageId: res.providerMessageId };
}

export async function sendMonthlyOwnerReport(orgId: string) {
  const target = await resolveOwnerWhatsAppTarget(orgId);
  if (!target) return { ok: false, reason: 'whatsapp_not_configured' };

  const metrics = await getOwnerDashboardMetrics(orgId);
  const baselineOverdue = metrics.baseline?.totalOverdue ?? metrics.kpis.totalOverdue;

  const res = await defaultWhatsAppChannel.sendTemplate({
    phoneNumberId: target.phoneNumberId,
    accessToken: target.accessToken,
    to: target.ownerPhone,
    templateName: 'boldlabs_owner_monthly_report',
    languageCode: 'en',
    components: [
      {
        type: 'body',
        parameters: [
          { type: 'text', text: target.orgName },
          { type: 'text', text: metrics.period.from.slice(0, 7) },
          { type: 'text', text: formatINR(metrics.kpis.totalOverdue, false) },
          { type: 'text', text: formatINR(baselineOverdue, false) },
          { type: 'text', text: formatINR(metrics.kpis.paidWithin7Days.amount, false) },
          { type: 'text', text: formatINR(metrics.messaging.totalCostInr, false) },
        ],
      },
      {
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: 'dashboard' }],
      },
    ],
  });

  return { ok: true, providerMessageId: res.providerMessageId };
}
