import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getISTDateParts } from '@/lib/format';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';
import {
  buildSendBatchForDate,
  dispatchSendBatch,
  evaluateOverduePromises,
} from '@/lib/reminders/engine';
import { sendDailyOwnerSummary, sendMonthlyOwnerReport } from '@/lib/reports/summary-service';

const CronTaskSchema = z.enum([
  'build',
  'dispatch',
  'evaluate_promises',
  'daily_summary',
  'monthly_report',
]);

async function executeCronTask(task: z.infer<typeof CronTaskSchema>, sendDate?: string) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const prisma = getPrisma();
  const orgs = await prisma.organization.findMany({
    where: { paused: false, wabaId: { not: null } },
    select: { id: true },
  });

  const now = new Date();
  const todayIst = getISTDateParts(now).isoDate;
  const tomorrowIst = getISTDateParts(new Date(now.getTime() + 86_400_000)).isoDate;
  const results: Array<Record<string, unknown>> = [];

  for (const org of orgs) {
    try {
      if (task === 'build') {
        results.push({ orgId: org.id, ...(await buildSendBatchForDate(org.id, sendDate ?? tomorrowIst)) });
      } else if (task === 'dispatch') {
        const targetDate = new Date(`${sendDate ?? todayIst}T00:00:00.000Z`);
        const batch = await prisma.sendBatch.findUnique({
          where: { orgId_sendDate: { orgId: org.id, sendDate: targetDate } },
          select: { id: true },
        });
        if (batch) {
          results.push({
            orgId: org.id,
            ...(await dispatchSendBatch({ orgId: org.id, batchId: batch.id, now })),
          });
        }
      } else if (task === 'evaluate_promises') {
        results.push({ orgId: org.id, ...(await evaluateOverduePromises(org.id, now)) });
      } else if (task === 'daily_summary') {
        results.push({ orgId: org.id, ...(await sendDailyOwnerSummary(org.id)) });
      } else if (task === 'monthly_report') {
        results.push({ orgId: org.id, ...(await sendMonthlyOwnerReport(org.id)) });
      }
    } catch (err) {
      results.push({
        orgId: org.id,
        error: err instanceof Error ? err.message : 'Cron task failed',
      });
    }
  }

  return NextResponse.json({ ok: true, task, orgsProcessed: orgs.length, results });
}

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  return Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
}

/**
 * Vercel Crons invoke GET with Authorization: Bearer <CRON_SECRET>.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron call' }, { status: 401 });
  }
  const task = CronTaskSchema.parse(req.nextUrl.searchParams.get('task') ?? 'dispatch');
  const sendDate = req.nextUrl.searchParams.get('sendDate') ?? undefined;
  return executeCronTask(task, sendDate);
}

/**
 * External schedulers (Upstash QStash / GitHub Actions / crontab) can invoke POST.
 */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron call' }, { status: 401 });
  }
  const body = z
    .object({
      task: CronTaskSchema,
      sendDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    })
    .parse(await req.json());
  return executeCronTask(body.task, body.sendDate);
}
