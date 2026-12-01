import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getISTDateParts } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { buildSendBatchForDate, getOrgFreshnessStatus } from '@/lib/reminders/engine';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

const BuildSchema = z.object({
  sendDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET() {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const prisma = getPrisma();

    const [org, freshness, baseline, batches] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: ctx.orgId },
        select: {
          id: true,
          name: true,
          paused: true,
          approvalModeEnabled: true,
          approvalModeUntil: true,
          whatsappNumber: true,
          goLiveAt: true,
        },
      }),
      getOrgFreshnessStatus(ctx.orgId),
      prisma.baselineSnapshot.findUnique({ where: { orgId: ctx.orgId } }),
      prisma.sendBatch.findMany({
        where: { orgId: ctx.orgId },
        orderBy: { sendDate: 'desc' },
        take: 7,
        include: {
          approvedBy: { select: { name: true } },
          items: {
            include: {
              customer: { select: { id: true, name: true, normalizedPhone: true, area: true, language: true } },
            },
            orderBy: { computedBalance: 'desc' },
          },
        },
      }),
    ]);

    return NextResponse.json({
      org,
      freshness,
      baseline: baseline
        ? {
            ...baseline,
            totalOverdue: Number(baseline.totalOverdue),
            avgDaysLate: Number(baseline.avgDaysLate),
          }
        : null,
      batches: batches.map((b) => ({
        ...b,
        sendDate: b.sendDate.toISOString().slice(0, 10),
        items: b.items.map((item) => ({
          ...item,
          computedBalance: Number(item.computedBalance),
        })),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const body = BuildSchema.parse(await req.json().catch(() => ({})));
    const tomorrow = new Date(Date.now() + 86_400_000);
    const sendDate = body.sendDate ?? getISTDateParts(tomorrow).isoDate;

    const result = await buildSendBatchForDate(ctx.orgId, sendDate);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
