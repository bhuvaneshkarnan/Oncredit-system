import { decryptSecret } from '@/lib/crypto';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { formatINR, getISTDateParts, isWithinSendWindowIST, normalizeIndianPhone } from '@/lib/format';
import { createPaymentShortLink } from '@/lib/payments/razorpay';
import { getPrisma } from '@/lib/prisma';

export interface DataFreshnessStatus {
  isStale: boolean;
  lastImportAt: Date | null;
  daysSinceImport: number | null;
  staleLimitDays: number;
}

export async function getOrgFreshnessStatus(orgId: string, now = new Date()): Promise<DataFreshnessStatus> {
  const prisma = getPrisma();
  const [org, latestImport] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { staleLimitDays: true },
    }),
    prisma.importBatch.findFirst({
      where: { orgId, undoneAt: null },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);

  const staleLimitDays = org?.staleLimitDays ?? 7;
  if (!latestImport) {
    return { isStale: true, lastImportAt: null, daysSinceImport: null, staleLimitDays };
  }

  const daysSinceImport = Math.floor((now.getTime() - latestImport.createdAt.getTime()) / 86_400_000);
  return {
    isStale: daysSinceImport > staleLimitDays,
    lastImportAt: latestImport.createdAt,
    daysSinceImport,
    staleLimitDays,
  };
}

/**
 * Pure helper computing balance-weighted average days late for Day-1 Baseline Snapshots.
 */
export function computeBaselineMetrics(
  invoices: Array<{ customerId: string; balance: number; dueDate: Date }>,
  asOfDate: Date
): { totalOverdue: number; overdueCustomers: number; avgDaysLate: number } {
  const overdueCustomers = new Set<string>();
  let totalOverdue = 0;
  let weightedDaysSum = 0;

  for (const inv of invoices) {
    if (inv.balance <= 0) continue;
    const daysLate = Math.floor((asOfDate.getTime() - inv.dueDate.getTime()) / 86_400_000);
    if (daysLate <= 0) continue;
    overdueCustomers.add(inv.customerId);
    totalOverdue += inv.balance;
    weightedDaysSum += inv.balance * daysLate;
  }

  const avgDaysLate = totalOverdue > 0 ? Number((weightedDaysSum / totalOverdue).toFixed(2)) : 0;
  return {
    totalOverdue: Number(totalOverdue.toFixed(2)),
    overdueCustomers: overdueCustomers.size,
    avgDaysLate,
  };
}

/**
 * Captures immutable Day-1 Baseline Snapshot on first automatic go-live (PRD Section 4.9).
 */
export async function ensureDay1BaselineSnapshot(orgId: string, now = new Date()) {
  const prisma = getPrisma();
  const existing = await prisma.baselineSnapshot.findUnique({ where: { orgId } });
  if (existing) return existing;

  const openInvoices = await prisma.invoice.findMany({
    where: { orgId, status: { in: ['open', 'partly_paid'] } },
    select: { customerId: true, balance: true, dueDate: true },
  });

  const metrics = computeBaselineMetrics(
    openInvoices.map((i) => ({
      customerId: i.customerId,
      balance: Number(i.balance),
      dueDate: i.dueDate,
    })),
    now
  );

  const [snapshot] = await prisma.$transaction([
    prisma.baselineSnapshot.create({
      data: {
        orgId,
        takenAt: now,
        totalOverdue: metrics.totalOverdue,
        overdueCustomers: metrics.overdueCustomers,
        avgDaysLate: metrics.avgDaysLate,
      },
    }),
    prisma.organization.update({
      where: { id: orgId },
      data: {
        goLiveAt: now,
        onboardingStatus: 'live',
        approvalModeUntil: new Date(now.getTime() + 14 * 86_400_000),
      },
    }),
  ]);

  return snapshot;
}

async function resolveOrgWhatsAppAuth(orgId: string): Promise<{
  phoneNumberId: string;
  accessToken: string;
  orgName: string;
  ownerPhone: string;
} | null> {
  const prisma = getPrisma();
  const [org, secret] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true, phoneNumberId: true, ownerPhone: true },
    }),
    prisma.organizationSecret.findUnique({
      where: { orgId },
      select: { metaAccessTokenEnc: true },
    }),
  ]);

  if (!org?.phoneNumberId) return null;
  const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
  const token =
    secret?.metaAccessTokenEnc && encKey
      ? decryptSecret(secret.metaAccessTokenEnc, encKey)
      : process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;

  if (!token) return null;
  return {
    phoneNumberId: org.phoneNumberId,
    accessToken: token,
    orgName: org.name,
    ownerPhone: org.ownerPhone,
  };
}

/**
 * Builds tomorrow's (or specified IST date's) consolidated SendBatch.
 * Respects consent, opt-out, disputes, pending promises, weekly cap, and Stale-Data Guard.
 */
export async function buildSendBatchForDate(orgId: string, sendDateIso: string) {
  const prisma = getPrisma();
  const freshness = await getOrgFreshnessStatus(orgId);
  if (freshness.isStale) {
    return {
      ok: false,
      skippedReason: 'stale_data' as const,
      freshness,
      itemCount: 0,
    };
  }

  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      id: true,
      name: true,
      approvalModeEnabled: true,
      maxRemindersPerWeek: true,
      paused: true,
    },
  });
  if (!org) throw new Error('Organization not found');

  const rules = await prisma.reminderRule.findMany({
    where: { orgId, active: true },
    orderBy: { daysOffset: 'asc' },
  });
  const activeOffsets = new Set(rules.map((r) => r.daysOffset));

  const targetDate = new Date(`${sendDateIso}T00:00:00.000Z`);
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);

  const [customers, templates, recentMessages, pendingPromises, brokenPromises] = await Promise.all([
    prisma.customer.findMany({
      where: {
        orgId,
        consentStatus: 'consented',
        optOut: false,
        disputeFlag: false,
        normalizedPhone: { not: null },
      },
      include: {
        invoices: {
          where: { status: { in: ['open', 'partly_paid'] } },
          orderBy: { dueDate: 'asc' },
        },
      },
    }),
    prisma.template.findMany({
      where: {
        orgId,
        name: { in: ['boldlabs_payment_reminder_friendly', 'boldlabs_payment_reminder_firm'] },
      },
    }),
    prisma.message.groupBy({
      by: ['customerId'],
      where: {
        orgId,
        direction: 'outbound',
        customerId: { not: null },
        createdAt: { gte: sevenDaysAgo },
      },
      _count: { id: true },
    }),
    prisma.promiseToPay.findMany({
      where: {
        orgId,
        status: 'pending',
        promisedDate: { gte: targetDate },
      },
      select: { customerId: true },
    }),
    prisma.promiseToPay.findMany({
      where: { orgId, status: 'broken' },
      select: { customerId: true },
    }),
  ]);

  const sentThisWeekMap = new Map(
    recentMessages.filter((r) => r.customerId).map((r) => [r.customerId!, r._count.id])
  );
  const pendingPromiseSet = new Set(pendingPromises.map((p) => p.customerId));
  const brokenPromiseSet = new Set(brokenPromises.map((p) => p.customerId));

  const candidates: Array<{
    customerId: string;
    invoiceIds: string[];
    computedBalance: number;
    tone: 'friendly' | 'firm';
    templateId: string | null;
  }> = [];

  for (const c of customers) {
    if (pendingPromiseSet.has(c.id)) continue;
    if ((sentThisWeekMap.get(c.id) ?? 0) >= org.maxRemindersPerWeek) continue;

    const payableInvoices = c.invoices.filter((inv) => Number(inv.balance) > 0);
    if (payableInvoices.length === 0) continue;

    // Trigger if any open invoice matches an active offset rule OR is overdue past the 1-day grace period (PRD Sec 7)
    let maxDaysLate = -999;
    let matchesRule = false;
    for (const inv of payableInvoices) {
      const offset = Math.floor((targetDate.getTime() - inv.dueDate.getTime()) / 86_400_000);
      if (offset > maxDaysLate) maxDaysLate = offset;
      if (activeOffsets.has(offset) || offset >= 2) {
        matchesRule = true;
      }
    }
    if (!matchesRule) continue;

    const tone: 'friendly' | 'firm' =
      maxDaysLate >= 15 || brokenPromiseSet.has(c.id) ? 'firm' : 'friendly';
    const tplName =
      tone === 'firm' ? 'boldlabs_payment_reminder_firm' : 'boldlabs_payment_reminder_friendly';
    const tpl =
      templates.find((t) => t.name === tplName && t.language === c.language) ??
      templates.find((t) => t.name === tplName && t.language === 'en') ??
      null;

    const computedBalance = payableInvoices.reduce((s, inv) => s + Number(inv.balance), 0);
    candidates.push({
      customerId: c.id,
      invoiceIds: payableInvoices.map((inv) => inv.id),
      computedBalance,
      tone,
      templateId: tpl?.id ?? null,
    });
  }

  const batch = await prisma.$transaction(async (tx) => {
    const upserted = await tx.sendBatch.upsert({
      where: { orgId_sendDate: { orgId, sendDate: targetDate } },
      update: {
        status: org.approvalModeEnabled ? 'pending_approval' : 'approved',
      },
      create: {
        orgId,
        sendDate: targetDate,
        status: org.approvalModeEnabled ? 'pending_approval' : 'approved',
      },
    });

    await tx.sendBatchItem.deleteMany({
      where: { batchId: upserted.id, dispatchStatus: 'pending' },
    });

    if (candidates.length > 0) {
      await tx.sendBatchItem.createMany({
        data: candidates.map((item) => ({
          batchId: upserted.id,
          orgId,
          customerId: item.customerId,
          invoiceIds: item.invoiceIds,
          computedBalance: item.computedBalance,
          tone: item.tone,
          templateId: item.templateId,
        })),
        skipDuplicates: true,
      });
    }

    return upserted;
  });

  return {
    ok: true,
    batchId: batch.id,
    status: batch.status,
    sendDate: sendDateIso,
    itemCount: candidates.length,
    totalBalance: candidates.reduce((s, c) => s + c.computedBalance, 0),
  };
}

/**
 * Dispatches an approved SendBatch inside quiet hours, re-verifying live balance and consent per customer.
 */
export async function dispatchSendBatch(params: {
  orgId: string;
  batchId: string;
  now?: Date;
  bypassQuietHoursForManualTest?: boolean;
}) {
  const now = params.now ?? new Date();
  const prisma = getPrisma();
  const org = await prisma.organization.findUnique({ where: { id: params.orgId } });
  if (!org) throw new Error('Organization not found');
  if (org.paused) return { ok: false, reason: 'org_paused', sent: 0 };

  const freshness = await getOrgFreshnessStatus(params.orgId, now);
  if (freshness.isStale) {
    return { ok: false, reason: 'stale_data', sent: 0 };
  }

  if (
    !params.bypassQuietHoursForManualTest &&
    !isWithinSendWindowIST(now, org.quietHoursStart, org.quietHoursEnd, org.blockSundays, org.blockedDates)
  ) {
    return { ok: false, reason: 'outside_quiet_hours', sent: 0 };
  }

  const batch = await prisma.sendBatch.findFirst({
    where: { id: params.batchId, orgId: params.orgId },
    include: {
      items: {
        where: { excluded: false, dispatchStatus: 'pending' },
        include: {
          customer: {
            include: {
              invoices: {
                where: { status: { in: ['open', 'partly_paid'] } },
                orderBy: { dueDate: 'asc' },
              },
            },
          },
        },
      },
    },
  });

  if (!batch) throw new Error('Batch not found');

  // Approval Mode Hold Guard
  if (batch.status === 'pending_approval') {
    await prisma.sendBatch.update({
      where: { id: batch.id },
      data: { status: 'held' },
    });
    await prisma.taskAlert.create({
      data: {
        orgId: params.orgId,
        type: 'escalation_owner',
        status: 'open',
        note: `Reminder batch for ${batch.sendDate.toISOString().slice(0, 10)} was held because it was not approved before send time.`,
      },
    });
    return { ok: false, reason: 'held_unapproved', sent: 0 };
  }

  if (batch.status !== 'approved') {
    return { ok: false, reason: `invalid_batch_status_${batch.status}`, sent: 0 };
  }

  const waAuth = await resolveOrgWhatsAppAuth(params.orgId);
  if (!waAuth) {
    return { ok: false, reason: 'whatsapp_not_connected', sent: 0 };
  }

  await ensureDay1BaselineSnapshot(params.orgId, now);

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const item of batch.items) {
    const c = item.customer;
    const liveBalance = c.invoices.reduce((s, inv) => s + Number(inv.balance), 0);

    // Live pre-send re-verification
    if (c.consentStatus !== 'consented' || c.optOut || c.disputeFlag || !c.normalizedPhone || liveBalance <= 0) {
      await prisma.sendBatchItem.update({
        where: { id: item.id },
        data: { dispatchStatus: 'skipped', excludeReason: 'Live pre-send check failed (paid/unconsented/disputed)' },
      });
      skippedCount += 1;
      continue;
    }

    const firstInv = c.invoices[0];
    const invSummary =
      c.invoices.length > 1 ? `${firstInv.number} (+${c.invoices.length - 1} bills)` : firstInv.number;
    const oldestDue = firstInv.dueDate.toISOString().slice(0, 10);

    const payLink = await createPaymentShortLink({
      orgId: params.orgId,
      customerId: c.id,
      invoiceIds: c.invoices.map((i) => i.id),
      amount: liveBalance,
      description: `${org.name} ${invSummary}`,
    });

    const templateName =
      item.tone === 'firm' ? 'boldlabs_payment_reminder_firm' : 'boldlabs_payment_reminder_friendly';
    const lang = c.language === 'ta' ? 'ta' : 'en';

    try {
      const sendRes = await defaultWhatsAppChannel.sendTemplate({
        phoneNumberId: waAuth.phoneNumberId,
        accessToken: waAuth.accessToken,
        to: c.normalizedPhone,
        templateName,
        languageCode: lang,
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: c.name },
              { type: 'text', text: org.name },
              { type: 'text', text: invSummary },
              { type: 'text', text: formatINR(liveBalance, false) },
              { type: 'text', text: oldestDue },
            ],
          },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: payLink.code }],
          },
        ],
      });

      const msgRow = await prisma.message.create({
        data: {
          orgId: params.orgId,
          customerId: c.id,
          direction: 'outbound',
          templateName,
          body: `Reminder (${item.tone}): ${invSummary} Rs. ${formatINR(liveBalance, false)}`,
          status: 'sent',
          providerId: sendRes.providerMessageId,
          sentAt: now,
        },
      });

      await prisma.sendBatchItem.update({
        where: { id: item.id },
        data: { dispatchStatus: 'sent', messageId: msgRow.id },
      });
      sentCount += 1;
    } catch (err) {
      await prisma.sendBatchItem.update({
        where: { id: item.id },
        data: {
          dispatchStatus: 'failed',
          excludeReason: err instanceof Error ? err.message : 'Meta send error',
        },
      });
      failedCount += 1;
    }
  }

  await prisma.sendBatch.update({
    where: { id: batch.id },
    data: { status: 'sent' },
  });

  return { ok: true, sent: sentCount, skipped: skippedCount, failed: failedCount };
}

/**
 * Sends a preview test reminder directly to the owner's own WhatsApp number (PRD Section 4.5).
 */
export async function sendTestReminderToOwner(orgId: string) {
  const waAuth = await resolveOrgWhatsAppAuth(orgId);
  if (!waAuth) {
    throw new Error('Connect your WhatsApp Business number first before sending a test reminder.');
  }

  const normalizedOwner = normalizeIndianPhone(waAuth.ownerPhone);
  if (!normalizedOwner) {
    throw new Error('Owner phone number is invalid; update it in Settings.');
  }

  const res = await defaultWhatsAppChannel.sendTemplate({
    phoneNumberId: waAuth.phoneNumberId,
    accessToken: waAuth.accessToken,
    to: normalizedOwner,
    templateName: 'boldlabs_payment_reminder_friendly',
    languageCode: 'en',
    components: [
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Test Retailer Store' },
          { type: 'text', text: waAuth.orgName },
          { type: 'text', text: 'INV-TEST-001' },
          { type: 'text', text: '24,500' },
          { type: 'text', text: getISTDateParts(new Date()).isoDate },
        ],
      },
      {
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: 'demo_test' }],
      },
    ],
  });

  return { ok: true, to: normalizedOwner, providerMessageId: res.providerMessageId };
}

/**
 * Evaluates pending promises whose promisedDate has passed -> marks broken & alerts Salesman/Owner.
 */
export async function evaluateOverduePromises(orgId: string, now = new Date()) {
  const prisma = getPrisma();
  const todayIst = new Date(`${getISTDateParts(now).isoDate}T00:00:00.000Z`);

  const expiredPromises = await prisma.promiseToPay.findMany({
    where: {
      orgId,
      status: 'pending',
      promisedDate: { lt: todayIst },
    },
    include: {
      customer: { select: { id: true, name: true, salesmanId: true } },
    },
  });

  let brokenCount = 0;
  for (const prom of expiredPromises) {
    await prisma.$transaction([
      prisma.promiseToPay.update({
        where: { id: prom.id },
        data: { status: 'broken', evaluatedAt: now },
      }),
      prisma.taskAlert.create({
        data: {
          orgId,
          customerId: prom.customerId,
          type: 'escalation_salesman',
          assignedToId: prom.customer.salesmanId,
          status: 'open',
          note: `Broken promise: ${prom.customer.name} promised ${formatINR(Number(prom.amount))} by ${prom.promisedDate.toISOString().slice(0, 10)}. Next reminder uses Firm tone.`,
          payload: { promiseId: prom.id },
        },
      }),
    ]);
    brokenCount += 1;
  }

  return { evaluated: expiredPromises.length, markedBroken: brokenCount };
}
