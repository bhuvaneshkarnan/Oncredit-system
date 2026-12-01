import { NextResponse } from 'next/server';
import { sendTestReminderToOwner } from '@/lib/reminders/engine';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST() {
  try {
    const ctx = await requireStaffContext(['owner']);
    const result = await sendTestReminderToOwner(ctx.orgId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
