import { NextRequest, NextResponse } from 'next/server';
import { parseOutstandingFile } from '@/lib/erp/import-parser';
import { findMissingOpenInvoices } from '@/lib/erp/import-service';
import { getOptionalStaffContext } from '@/lib/tenant-context';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const creditDaysRaw = formData.get('defaultCreditDays');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Upload a CSV or XLSX file under field "file".' }, { status: 400 });
    }

    const buffer = await file.arrayBuffer();
    const defaultCreditDays = creditDaysRaw ? Number(creditDaysRaw) : 30;
    const preview = await parseOutstandingFile({
      buffer,
      fileName: file.name,
      defaultCreditDays: Number.isFinite(defaultCreditDays) ? defaultCreditDays : 30,
    });

    const ctx = await getOptionalStaffContext();
    const missingOpenInvoices =
      ctx && (ctx.role === 'owner' || ctx.role === 'accountant')
        ? await findMissingOpenInvoices(ctx.orgId, preview)
        : [];

    return NextResponse.json({
      ok: true,
      fileName: file.name,
      authenticated: Boolean(ctx),
      canCommit: Boolean(ctx && (ctx.role === 'owner' || ctx.role === 'accountant')),
      role: ctx?.role ?? null,
      missingOpenInvoices,
      ...preview,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to parse uploaded file' },
      { status: 400 }
    );
  }
}
