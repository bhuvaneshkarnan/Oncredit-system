import { parsePhoneNumberFromString } from 'libphonenumber-js';

const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Formats an amount in Indian Rupee lakh/crore grouping (e.g. 125000 -> "1,25,000").
 */
export function formatINR(amount: number, includeSymbol = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
  return includeSymbol ? `₹${formatted}` : formatted;
}

/**
 * Formats large rupee amounts cleanly for summary tiles (e.g. 480000 -> "₹4.8L", 12500000 -> "₹1.25Cr").
 */
export function formatINRCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_00_00_000) {
    const val = Number((abs / 1_00_00_000).toFixed(2)).toString();
    return `${sign}₹${val}Cr`;
  }
  if (abs >= 1_00_000) {
    const val = Number((abs / 1_00_000).toFixed(1)).toString();
    return `${sign}₹${val}L`;
  }
  return formatINR(safe);
}

/**
 * Normalizes an Indian phone number into WhatsApp Graph API canonical format: "91XXXXXXXXXX".
 * Returns null if invalid or non-mobile/unparseable.
 */
export function normalizeIndianPhone(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim();
  if (!cleaned) return null;

  const parsed = parsePhoneNumberFromString(cleaned, 'IN');
  if (!parsed || !parsed.isValid()) {
    return null;
  }

  // Strip leading '+' for Meta wa_id compatibility (e.g. "919876543210")
  const e164 = parsed.number.replace(/^\+/, '');
  if (parsed.country === 'IN' && !/^91[6-9]\d{9}$/.test(e164)) {
    return null;
  }
  return e164;
}

/**
 * Computes Indian Financial Year string ("FY26-27") for an invoice date (Apr 1 - Mar 31).
 */
export function getIndianFiscalYear(date: Date): string {
  const istParts = getISTDateParts(date);
  const startYear = istParts.month >= 4 ? istParts.year : istParts.year - 1;
  const endYear = startYear + 1;
  return `FY${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

/**
 * Extracts IST calendar parts safely regardless of host OS / server UTC timezone.
 */
export function getISTDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0=Sun..6=Sat
  isoDate: string; // YYYY-MM-DD
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const parts = formatter.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get('year'));
  const month = Number(map.get('month'));
  const day = Number(map.get('day'));
  const hour = Number(map.get('hour')) % 24;
  const minute = Number(map.get('minute'));
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = weekdayMap[map.get('weekday') ?? 'Mon'] ?? 1;
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, weekday, isoDate };
}

/**
 * Enforces PRD quiet-hours + Sunday/festival blocking strictly in Asia/Kolkata.
 */
export function isWithinSendWindowIST(
  now: Date,
  quietStart = '09:30',
  quietEnd = '19:30',
  blockSundays = true,
  blockedDates: string[] = []
): boolean {
  const ist = getISTDateParts(now);
  if (blockSundays && ist.weekday === 0) return false;
  if (blockedDates.includes(ist.isoDate)) return false;

  const [sh, sm] = quietStart.split(':').map(Number);
  const [eh, em] = quietEnd.split(':').map(Number);
  const nowMins = ist.hour * 60 + ist.minute;
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;

  return nowMins >= startMins && nowMins <= endMins;
}
