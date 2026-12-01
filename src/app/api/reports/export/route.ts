import { NextRequest, NextResponse } from 'next/server';
import { generateDashboardExcelBuffer } from '@/lib/reports/summary-service';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const from = req.nextUrl.searchParams.get('from') || undefined;
    const to = req.nextUrl.searchParams.get('to') || undefined;

    const buf = await generateDashboardExcelBuffer(ctx.orgId, { from, to });
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="boldlabs_collections_report.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
