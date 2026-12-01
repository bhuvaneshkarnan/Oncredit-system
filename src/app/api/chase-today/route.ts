import { NextRequest, NextResponse } from 'next/server';
import { getChaseTodayList } from '@/lib/collections/chase-service';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireStaffContext();
    const area = req.nextUrl.searchParams.get('area')?.trim() || undefined;
    const salesmanId = req.nextUrl.searchParams.get('salesmanId')?.trim() || undefined;

    const data = await getChaseTodayList(ctx, { area, salesmanId });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
