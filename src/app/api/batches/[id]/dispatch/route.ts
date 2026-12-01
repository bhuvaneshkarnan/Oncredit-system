import { NextRequest, NextResponse } from 'next/server';
import { dispatchSendBatch } from '@/lib/reminders/engine';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { bypassQuietHours?: boolean };

    const result = await dispatchSendBatch({
      orgId: ctx.orgId,
      batchId: id,
      bypassQuietHoursForManualTest: Boolean(body.bypassQuietHours),
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
