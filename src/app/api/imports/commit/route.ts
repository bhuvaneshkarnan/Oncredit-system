import { NextRequest, NextResponse } from 'next/server';
import { parseOutstandingFile } from '@/lib/erp/import-parser';
import { commitImportBatch } from '@/lib/erp/import-service';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireStaffContext(['owner', 'accountant']);
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Upload a CSV or XLSX file under field "file".' }, { status: 400 });
    }

    const closeMissingInvoices = formData.get('closeMissingInvoices') === 'true';
    const ownerConfirmedBulkConsent =
      ctx.role === 'owner' && formData.get('ownerConfirmedBulkConsent') === 'true';
    const bulkConsentSourceNote = String(formData.get('bulkConsentSourceNote') ?? '');
    const creditDaysRaw = formData.get('defaultCreditDays');
    const defaultCreditDays = creditDaysRaw ? Number(creditDaysRaw) : 30;

    const buffer = await file.arrayBuffer();
    const preview = await parseOutstandingFile({
      buffer,
      fileName: file.name,
      defaultCreditDays: Number.isFinite(defaultCreditDays) ? defaultCreditDays : 30,
    });

    const summary = await commitImportBatch({
      ctx,
      fileName: file.name,
      preview,
      closeMissingInvoices,
      ownerConfirmedBulkConsent,
      bulkConsentSourceNote,
    });

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return handleApiError(err);
  }
}
