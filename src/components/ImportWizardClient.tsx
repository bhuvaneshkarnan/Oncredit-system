'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { ImportPreviewResult } from '@/lib/erp/import-parser';
import type { MissingInvoiceCandidate } from '@/lib/erp/import-service';
import { formatINR } from '@/lib/format';

interface PreviewApiResponse extends ImportPreviewResult {
  fileName?: string;
  authenticated?: boolean;
  canCommit?: boolean;
  role?: string | null;
  missingOpenInvoices?: MissingInvoiceCandidate[];
}

interface ImportHistoryItem {
  id: string;
  fileName: string;
  erpType: string;
  rowsTotal: number;
  rowsOk: number;
  rowsFailed: number;
  undoneAt: string | null;
  createdAt: string;
  createdBy?: { name: string } | null;
}

const SAMPLE_TALLY_CSV = [
  'Date,Ref. No.,Party Name,Phone,Pending Amount',
  ',,Sri Murugan Stores,9876543210,"73,200.00 Dr"',
  '14-Nov-26,INV-101,,,"48,200.00 Dr"',
  '20-Nov-26,INV-102,,,"25,000.00 Dr"',
  ',,Anbu Super Market,09443123456,"1,15,500.00 Dr"',
  '02-Nov-26,INV-088,,,"1,15,500.00 Dr"',
  '21-Nov-26,INV-103,Meenakshi Traders,12345,"10,000.00 Dr"',
  ',,Grand Total,,"1,98,700.00 Dr"',
].join('\n');

export function ImportWizardClient() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [result, setResult] = useState<PreviewApiResponse | null>(null);
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const [closeMissing, setCloseMissing] = useState(false);
  const [bulkConsent, setBulkConsent] = useState(false);
  const [bulkConsentNote, setBulkConsentNote] = useState('Invoice terms / verbal order consent');
  const [commitBanner, setCommitBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/imports');
      if (res.ok) {
        const json = (await res.json()) as { imports: ImportHistoryItem[] };
        setHistory(json.imports ?? []);
      }
    } catch {
      // Unauthenticated or not permitted (e.g. Salesman)
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const runPreview = async (file: File) => {
    setSelectedFile(file);
    setLoading(true);
    setError(null);
    setCommitBanner(null);
    setCloseMissing(false);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('defaultCreditDays', '30');
      const res = await fetch('/api/imports/preview', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Failed to parse file');
        setResult(null);
      } else {
        setResult(json as PreviewApiResponse);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void runPreview(file);
  };

  const loadSampleTally = () => {
    const file = new File([SAMPLE_TALLY_CSV], 'sample_tally_bills_receivable.csv', {
      type: 'text/csv',
    });
    void runPreview(file);
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setCommitting(true);
    setError(null);
    setCommitBanner(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('defaultCreditDays', '30');
      formData.append('closeMissingInvoices', String(closeMissing));
      formData.append('ownerConfirmedBulkConsent', String(bulkConsent));
      formData.append('bulkConsentSourceNote', bulkConsentNote);

      const res = await fetch('/api/imports/commit', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Failed to commit import');
      } else {
        setCommitBanner(
          `Committed import: ${json.customersCreated} new customers, ${json.invoicesCreated} created + ${json.invoicesUpdated} updated invoices, ${json.missingInvoicesClosed} missing closed.`
        );
        await loadHistory();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  const handleUndo = async (importId: string) => {
    setUndoingId(importId);
    setError(null);
    try {
      const res = await fetch(`/api/imports/${importId}/undo`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Undo failed');
      } else {
        setCommitBanner(
          `Undid last import: restored ${json.restoredUpdated} invoices, reopened ${json.reopenedMissing}, removed ${json.deletedCreated} newly created.`
        );
        await loadHistory();
      }
    } finally {
      setUndoingId(null);
    }
  };

  const latestActiveId = history.find((h) => !h.undoneAt)?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] px-4 py-3 text-xs">
        <span className="font-medium text-[var(--muted-ink)]">Download ready ERP template:</span>
        <div className="flex flex-wrap gap-2">
          {(['tally', 'busy', 'marg', 'vyapar'] as const).map((erp) => (
            <a
              key={erp}
              href={`/api/imports/template?erp=${erp}`}
              className="inline-flex items-center gap-1 rounded border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-2.5 py-1 font-semibold uppercase text-[var(--deep-ink)] hover:bg-white"
            >
              <Download className="h-3 w-3" />
              {erp}
            </a>
          ))}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-xl border border-dashed border-[var(--deep-ink)]/30 bg-[var(--card-surface)] p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="mt-0.5 h-6 w-6 text-[var(--settled-emerald)]" />
          <div>
            <h2 className="text-sm font-bold text-[var(--deep-ink)]">
              Upload Distributor Outstanding Export (.xlsx or .csv)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted-ink)]">
              Validates E.164 <code className="font-mono-num">+91</code> phones, Tally grouped rows,{' '}
              <code className="font-mono-num">Dr/Cr</code> amounts, and fiscal-year uniqueness before saving.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95">
            <Upload className="h-3.5 w-3.5" />
            {loading ? 'Parsing...' : 'Choose File'}
            <input type="file" accept=".csv,.xlsx" onChange={handleFileChange} className="hidden" />
          </label>
          <button
            type="button"
            onClick={loadSampleTally}
            className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-xs font-semibold text-[var(--deep-ink)] hover:bg-white"
          >
            Test Sample Tally CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-[var(--broken-crimson)]">
          {error}
        </div>
      )}

      {commitBanner && (
        <div className="rounded-xl border border-emerald-200 bg-[var(--settled-emerald-soft)] p-4 text-xs font-semibold text-[var(--settled-emerald)]">
          {commitBanner}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
              <div className="text-xs text-[var(--muted-ink)]">Detected Format</div>
              <div className="mt-1 font-mono-num text-lg font-bold uppercase text-[var(--deep-ink)]">
                {result.erpDetected}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
              <div className="text-xs text-[var(--muted-ink)]">Valid Invoices</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-[var(--settled-emerald)]">
                {result.validRows.length}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
              <div className="text-xs text-[var(--muted-ink)]">Errors Flagged</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-[var(--overdue-amber)]">
                {result.invalidRows.length}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-4">
              <div className="text-xs text-[var(--muted-ink)]">Valid Outstanding</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-[var(--deep-ink)]">
                {formatINR(result.totalOutstanding)}
              </div>
            </div>
          </div>

          {/* Commit Panel */}
          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
            {!result.canCommit ? (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[var(--muted-ink)]">
                  Preview mode active. Sign in as an <strong>Owner</strong> or <strong>Accountant</strong> to
                  commit these invoices to your PostgreSQL ledger.
                </span>
                <Link
                  href="/login"
                  className="rounded-lg bg-[var(--deep-ink)] px-3.5 py-2 font-semibold text-white"
                >
                  Sign In to Commit
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {(result.missingOpenInvoices?.length ?? 0) > 0 && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-200 bg-[var(--overdue-amber-soft)] p-3 text-xs">
                    <input
                      type="checkbox"
                      checked={closeMissing}
                      onChange={(e) => setCloseMissing(e.target.checked)}
                      className="mt-0.5 accent-[var(--overdue-amber)]"
                    />
                    <span>
                      <strong>
                        {result.missingOpenInvoices!.length} currently-open invoice(s) are absent from this file.
                      </strong>{' '}
                      Check to mark them <em>Paid/Settled</em> (leave unchecked if this is a partial/area-filtered
                      export).
                    </span>
                  </label>
                )}

                {result.role === 'owner' && (
                  <div className="rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3 text-xs">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={bulkConsent}
                        onChange={(e) => setBulkConsent(e.target.checked)}
                        className="mt-0.5 accent-[var(--settled-emerald)]"
                      />
                      <span>
                        <strong>Owner Bulk Consent Confirmation:</strong> Confirm that new customers in this file
                        already gave WhatsApp reminder consent (logs source in DPDP consent history).
                      </span>
                    </label>
                    {bulkConsent && (
                      <input
                        type="text"
                        value={bulkConsentNote}
                        onChange={(e) => setBulkConsentNote(e.target.value)}
                        className="mt-2 w-full rounded border border-[var(--ledger-border)] bg-white px-2.5 py-1.5 text-xs"
                        placeholder="Consent source note (e.g. Order form terms)"
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-[var(--muted-ink)]">
                    Commits {result.validRows.length} valid rows atomically; {result.invalidRows.length} errored
                    rows are skipped.
                  </span>
                  <button
                    type="button"
                    disabled={committing || result.validRows.length === 0}
                    onClick={handleCommit}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {committing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Commit Import to Ledger
                  </button>
                </div>
              </div>
            )}
          </div>

          {result.invalidRows.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-[var(--overdue-amber-soft)] p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--overdue-amber)]">
                <AlertCircle className="h-4 w-4" />
                Validation Report — Fix Before Importing ({result.invalidRows.length} rows)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-amber-200 text-[var(--muted-ink)]">
                      <th className="py-2 pr-4">Row</th>
                      <th className="py-2 pr-4">Customer</th>
                      <th className="py-2 pr-4">Invoice</th>
                      <th className="py-2 pr-4">Phone</th>
                      <th className="py-2">Issues</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-200/70">
                    {result.invalidRows.map((errRow) => (
                      <tr key={`${errRow.rowNumber}-${errRow.invoiceNo}`}>
                        <td className="py-2 pr-4 font-mono-num">{errRow.rowNumber}</td>
                        <td className="py-2 pr-4 font-medium">{errRow.customerName}</td>
                        <td className="py-2 pr-4 font-mono-num">{errRow.invoiceNo}</td>
                        <td className="py-2 pr-4 font-mono-num">{errRow.phoneRaw || '—'}</td>
                        <td className="py-2 text-[var(--broken-crimson)]">{errRow.reasons.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--deep-ink)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--settled-emerald)]" />
              Ready to Upsert ({result.validRows.length} rows)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">WhatsApp Phone</th>
                    <th className="py-2 pr-4">Invoice (FY)</th>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Due Date</th>
                    <th className="py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ledger-border)]">
                  {result.validRows.map((row) => (
                    <tr key={`${row.invoiceNo}-${row.fiscalYear}`}>
                      <td className="py-2.5 pr-4 font-medium">{row.customerName}</td>
                      <td className="py-2.5 pr-4 font-mono-num text-[var(--settled-emerald)]">
                        {row.normalizedPhone}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-num">
                        {row.invoiceNo} <span className="text-[var(--muted-ink)]">({row.fiscalYear})</span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono-num">{row.invoiceDate}</td>
                      <td className="py-2.5 pr-4 font-mono-num">{row.dueDate}</td>
                      <td className="py-2.5 text-right font-mono-num font-semibold">
                        {formatINR(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--deep-ink)]">
            <History className="h-4 w-4 text-[var(--deep-ink)]" />
            Import History
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ledger-border)] text-[var(--muted-ink)]">
                  <th className="py-2 pr-4">File</th>
                  <th className="py-2 pr-4">Format</th>
                  <th className="py-2 pr-4">OK / Failed</th>
                  <th className="py-2 pr-4">Uploaded By</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ledger-border)]">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-4 font-medium">{item.fileName}</td>
                    <td className="py-2.5 pr-4 uppercase">{item.erpType}</td>
                    <td className="py-2.5 pr-4 font-mono-num">
                      {item.rowsOk} / {item.rowsFailed}
                    </td>
                    <td className="py-2.5 pr-4">{item.createdBy?.name ?? '—'}</td>
                    <td className="py-2.5 pr-4">
                      {item.undoneAt ? (
                        <span className="text-[var(--muted-ink)]">Undone</span>
                      ) : (
                        <span className="font-semibold text-[var(--settled-emerald)]">Active</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {item.id === latestActiveId && (
                        <button
                          type="button"
                          disabled={undoingId === item.id}
                          onClick={() => handleUndo(item.id)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--ledger-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--ledger-paper)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {undoingId === item.id ? 'Undoing...' : 'Undo Last Import'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
