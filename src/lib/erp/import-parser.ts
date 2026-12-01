import ExcelJS from 'exceljs';
import { getIndianFiscalYear, normalizeIndianPhone } from '@/lib/format';

export type ErpPreset = 'tally' | 'busy' | 'marg' | 'vyapar' | 'generic';

export interface ColumnMapping {
  customerName: string;
  phone: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string;
  amount: string;
  paid?: string;
  balance?: string;
  salesman?: string;
  area?: string;
}

export interface ParsedInvoiceRow {
  rowNumber: number;
  customerName: string;
  phoneRaw: string;
  normalizedPhone: string | null;
  invoiceNo: string;
  fiscalYear: string;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  amount: number;
  paid: number;
  balance: number;
  salesman?: string;
  area?: string;
}

export interface ImportRowError {
  rowNumber: number;
  customerName: string;
  invoiceNo: string;
  phoneRaw: string;
  reasons: string[];
}

export interface ImportPreviewResult {
  erpDetected: ErpPreset;
  headers: string[];
  rowsTotal: number;
  validRows: ParsedInvoiceRow[];
  invalidRows: ImportRowError[];
  totalOutstanding: number;
}

const DEFAULT_HEADER_ALIASES: Record<keyof ColumnMapping, string[]> = {
  customerName: ['customer name', 'party name', 'party', 'ledger name', 'customer', 'retailer'],
  phone: ['phone', 'mobile', 'whatsapp', 'contact', 'mobile no', 'phone no'],
  invoiceNo: ['invoice no', 'ref. no.', 'ref no', 'bill no', 'voucher no', 'invoice number', 'inv no'],
  invoiceDate: ['date', 'bill date', 'invoice date', 'voucher date'],
  dueDate: ['due date', 'due on', 'payment due date'],
  amount: ['amount', 'bill amount', 'opening amount', 'total', 'invoice amount', 'net amount'],
  paid: ['paid', 'received', 'paid amount', 'adjusted'],
  balance: ['balance', 'pending amount', 'closing balance', 'outstanding', 'due amount'],
  salesman: ['salesman', 'executive', 'rep', 'salesperson', 'agent'],
  area: ['area', 'route', 'beat', 'city', 'location'],
};

/**
 * Parses Indian formatted amounts like "1,25,000.00 Dr", "₹ 48,200", "(5,000)".
 */
export function parseIndianAmount(raw: unknown): { value: number | null; isCredit: boolean } {
  if (typeof raw === 'number') {
    return { value: Number.isFinite(raw) ? raw : null, isCredit: raw < 0 };
  }
  const str = String(raw ?? '').trim();
  if (!str) return { value: null, isCredit: false };

  const isCredit = /(?:^|[\d\s])Cr\.?$/i.test(str) || /^\(.*\)$/.test(str);
  const cleaned = str
    .replace(/\b(Rs\.?|INR)\b/gi, '')
    .replace(/(Dr|Cr)\.?$/i, '')
    .replace(/[₹,\s()]/g, '')
    .trim();

  if (!cleaned) return { value: null, isCredit };
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return { value: null, isCredit };
  return { value: isCredit ? -Math.abs(num) : num, isCredit };
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Parses Excel Date objects, DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, and Tally's DD-MMM-YY.
 */
export function parseIndianDate(raw: unknown): Date | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const d = new Date(Date.UTC(year, month, day));
    return d.getUTCMonth() === month && d.getUTCDate() === day ? d : null;
  }

  // Tally DD-MMM-YY or DD-MMM-YYYY (e.g., "14-Nov-26")
  const dMonY = str.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2,4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const month = MONTHS[dMonY[2].toLowerCase()];
    let year = Number(dMonY[3]);
    if (year < 100) year += 2000;
    if (month === undefined) return null;
    const d = new Date(Date.UTC(year, month, day));
    return d.getUTCMonth() === month && d.getUTCDate() === day ? d : null;
  }

  return null;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function detectColumnMapping(headers: string[]): Partial<ColumnMapping> {
  const normalizedHeaders = headers.map((h) => h.trim().toLowerCase());
  const mapping: Partial<ColumnMapping> = {};

  (Object.keys(DEFAULT_HEADER_ALIASES) as Array<keyof ColumnMapping>).forEach((field) => {
    const aliases = DEFAULT_HEADER_ALIASES[field];
    const matchIdx = normalizedHeaders.findIndex((h) => aliases.includes(h));
    if (matchIdx >= 0) {
      mapping[field] = headers[matchIdx];
    }
  });

  return mapping;
}

function cellToPrimitive(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value instanceof Date) return value;
    if ('result' in value && value.result !== undefined) return value.result;
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') return value.text;
  }
  return value;
}

/**
 * Parses CSV or XLSX bytes into validated invoice rows & actionable error list.
 * Supports flat tabular ERP files (Busy/Marg/Vyapar/Template) and Tally hierarchical exports.
 */
export async function parseOutstandingFile(params: {
  buffer: ArrayBuffer | Uint8Array;
  fileName: string;
  explicitMapping?: Partial<ColumnMapping>;
  defaultCreditDays?: number;
}): Promise<ImportPreviewResult> {
  const workbook = new ExcelJS.Workbook();
  const lower = params.fileName.toLowerCase();

  if (lower.endsWith('.csv')) {
    const { Readable } = await import('node:stream');
    const stream = Readable.from(Buffer.from(params.buffer as Uint8Array));
    await workbook.csv.read(stream);
  } else {
    await workbook.xlsx.load(Buffer.from(params.buffer as Uint8Array) as never);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('Uploaded file contains no worksheets.');
  }

  const rawRows: Array<{ rowNumber: number; cells: unknown[] }> = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = Array.isArray(row.values) ? row.values.slice(1).map(cellToPrimitive) : [];
    rawRows.push({ rowNumber, cells: values });
  });

  // Locate header row (first row containing at least 3 recognizable column keywords)
  let headerIdx = 0;
  let detectedMapping: Partial<ColumnMapping> = {};
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rawRows.length, 15); i += 1) {
    const candidateHeaders = rawRows[i].cells.map((c) => String(c ?? '').trim());
    const map = detectColumnMapping(candidateHeaders);
    if (Object.keys(map).length >= 3) {
      headerIdx = i;
      headers = candidateHeaders;
      detectedMapping = map;
      break;
    }
  }

  if (headers.length === 0 && rawRows.length > 0) {
    headers = rawRows[0].cells.map((c) => String(c ?? '').trim());
    detectedMapping = detectColumnMapping(headers);
  }

  const mapping: Partial<ColumnMapping> = {
    ...detectedMapping,
    ...params.explicitMapping,
  };

  const isTallyHierarchical =
    headers.some((h) => /ref\.?\s*no/i.test(h)) && headers.some((h) => /pending\s*amount/i.test(h));
  const erpDetected: ErpPreset = isTallyHierarchical ? 'tally' : 'generic';

  const colIdx = (colName?: string): number => {
    if (!colName) return -1;
    const target = colName.trim().toLowerCase();
    return headers.findIndex((h) => h.trim().toLowerCase() === target);
  };

  const idxCustomer = colIdx(mapping.customerName);
  const idxPhone = colIdx(mapping.phone);
  const idxInv = colIdx(mapping.invoiceNo);
  const idxDate = colIdx(mapping.invoiceDate);
  const idxDue = colIdx(mapping.dueDate);
  const idxAmount = colIdx(mapping.amount);
  const idxPaid = colIdx(mapping.paid);
  const idxBalance = colIdx(mapping.balance);
  const idxSalesman = colIdx(mapping.salesman);
  const idxArea = colIdx(mapping.area);

  const validRows: ParsedInvoiceRow[] = [];
  const invalidRows: ImportRowError[] = [];
  const seenInvoiceKeys = new Set<string>();
  const creditDays = params.defaultCreditDays ?? 30;

  let activeTallyParty = '';
  let activeTallyPhone = '';

  for (let i = headerIdx + 1; i < rawRows.length; i += 1) {
    const { rowNumber, cells } = rawRows[i];
    const get = (idx: number) => (idx >= 0 ? cells[idx] : '');

    const rawCustomer = String(get(idxCustomer) ?? '').trim();
    const rawInv = String(get(idxInv) ?? '').trim();
    const rawPhone = String(get(idxPhone) ?? '').trim();

    // Skip totals/summary footer rows
    if (/^(grand\s+total|total)$/i.test(rawCustomer) || /^(grand\s+total|total)$/i.test(rawInv)) {
      continue;
    }

    // Tally hierarchical support: row has Party Name but no Invoice No -> sets active group party
    if (isTallyHierarchical && rawCustomer && !rawInv) {
      activeTallyParty = rawCustomer;
      activeTallyPhone = rawPhone;
      continue;
    }

    const customerName = rawCustomer || activeTallyParty;
    const phoneRaw = rawPhone || activeTallyPhone;
    const reasons: string[] = [];

    if (!customerName) reasons.push('Missing customer name');
    if (!rawInv) reasons.push('Missing invoice number');

    const normalizedPhone = normalizeIndianPhone(phoneRaw);
    if (!phoneRaw) {
      reasons.push('Missing phone number');
    } else if (!normalizedPhone) {
      reasons.push(`Invalid Indian mobile number ("${phoneRaw}")`);
    }

    const parsedDate = parseIndianDate(get(idxDate));
    if (!parsedDate) {
      reasons.push('Invalid or missing invoice date');
    }

    let parsedDue = idxDue >= 0 ? parseIndianDate(get(idxDue)) : null;
    if (!parsedDue && parsedDate) {
      parsedDue = new Date(parsedDate.getTime() + creditDays * 86_400_000);
    }

    const amtParsed = parseIndianAmount(idxAmount >= 0 ? get(idxAmount) : get(idxBalance));
    const balParsed = idxBalance >= 0 ? parseIndianAmount(get(idxBalance)) : null;
    const paidParsed = idxPaid >= 0 ? parseIndianAmount(get(idxPaid)) : { value: 0, isCredit: false };

    let amount = amtParsed.value ?? 0;
    let paid = paidParsed.value ?? 0;
    let balance = balParsed?.value ?? Math.max(amount - paid, 0);

    if (idxAmount < 0 && balParsed?.value !== null && balParsed?.value !== undefined) {
      amount = balParsed.value;
      balance = balParsed.value;
      paid = 0;
    } else if (idxPaid < 0 && balParsed?.value !== null && balParsed?.value !== undefined) {
      balance = balParsed.value;
      paid = Math.max(amount - balance, 0);
    }

    if (amtParsed.value === null && (balParsed?.value === null || balParsed?.value === undefined)) {
      reasons.push('Missing invoice amount');
    } else if (amount < 0 || balance < 0) {
      reasons.push('Negative amount/credit entry requires manual adjustment');
    }

    const fiscalYear = parsedDate ? getIndianFiscalYear(parsedDate) : 'FY26-27';
    const dedupKey = `${rawInv.toLowerCase()}::${fiscalYear}`;
    if (rawInv && seenInvoiceKeys.has(dedupKey)) {
      reasons.push(`Duplicate invoice ${rawInv} (${fiscalYear}) in file`);
    } else if (rawInv) {
      seenInvoiceKeys.add(dedupKey);
    }

    if (reasons.length > 0) {
      invalidRows.push({
        rowNumber,
        customerName: customerName || '(Unknown)',
        invoiceNo: rawInv || '(Missing)',
        phoneRaw,
        reasons,
      });
      continue;
    }

    validRows.push({
      rowNumber,
      customerName,
      phoneRaw,
      normalizedPhone,
      invoiceNo: rawInv,
      fiscalYear,
      invoiceDate: toIsoDate(parsedDate!),
      dueDate: toIsoDate(parsedDue!),
      amount,
      paid,
      balance,
      salesman: idxSalesman >= 0 ? String(get(idxSalesman) ?? '').trim() || undefined : undefined,
      area: idxArea >= 0 ? String(get(idxArea) ?? '').trim() || undefined : undefined,
    });
  }

  const totalOutstanding = validRows.reduce((sum, r) => sum + r.balance, 0);

  return {
    erpDetected,
    headers,
    rowsTotal: validRows.length + invalidRows.length,
    validRows,
    invalidRows,
    totalOutstanding,
  };
}
