import { NextRequest, NextResponse } from 'next/server';
import { undoImportBatch } from '@/lib/erp/import-service';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const { id } = await context.params;
    const result = await undoImportBatch(ctx, id);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
