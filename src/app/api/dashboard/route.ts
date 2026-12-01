import { NextRequest, NextResponse } from 'next/server';
import { getOwnerDashboardMetrics } from '@/lib/reports/summary-service';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const from = req.nextUrl.searchParams.get('from') || undefined;
    const to = req.nextUrl.searchParams.get('to') || undefined;

    const metrics = await getOwnerDashboardMetrics(ctx.orgId, { from, to });
    return NextResponse.json(metrics);
  } catch (err) {
    return handleApiError(err);
  }
}
