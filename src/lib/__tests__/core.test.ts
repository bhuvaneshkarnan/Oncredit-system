import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, verifyMetaWebhookSignature } from '@/lib/crypto';
import { parseIndianAmount, parseIndianDate, parseOutstandingFile } from '@/lib/erp/import-parser';
import { computeChasePriorityScore } from '@/lib/collections/chase-service';
import { deriveInvoiceStatus } from '@/lib/erp/import-service';
import { verifyRazorpaySignature } from '@/lib/payments/payment-service';
import { computeBaselineMetrics } from '@/lib/reminders/engine';
import { generateCustomerStatementPdf } from '@/lib/reports/statement-pdf';
import { computePaidWithin7Days } from '@/lib/reports/summary-service';
import { customerScopeWhere, type TenantStaffContext } from '@/lib/tenant-context';
import {
  formatINR,
  formatINRCompact,
  getIndianFiscalYear,
  isWithinSendWindowIST,
  normalizeIndianPhone,
} from '@/lib/format';
import {
  CORE_UTILITY_TEMPLATES,
  lintMetaUtilityTemplate,
} from '@/lib/meta/templates';
import {
  calculateIndiaMessageCostInr,
  classifyInboundMessageIntent,
} from '@/lib/meta/webhook-handler';
import crypto from 'node:crypto';

describe('Format, IST Quiet Hours & Phone Normalization', () => {
  it('formats Indian rupee amounts in lakh/crore grouping and compact tiles', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(1840000)).toBe('₹18,40,000');
    expect(formatINRCompact(480000)).toBe('₹4.8L');
    expect(formatINRCompact(45000)).toBe('₹45,000');
  });

  it('normalizes valid Indian mobile numbers to 91XXXXXXXXXX and rejects invalid', () => {
    expect(normalizeIndianPhone('+91 98765 43210')).toBe('919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('919876543210');
    expect(normalizeIndianPhone('9876543210')).toBe('919876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('0452-2345678')).toBeNull(); // Madurai landline, not WhatsApp mobile
  });

  it('computes Indian Fiscal Year starting April 1', () => {
    expect(getIndianFiscalYear(new Date('2026-03-31T10:00:00Z'))).toBe('FY25-26');
    expect(getIndianFiscalYear(new Date('2026-04-01T10:00:00Z'))).toBe('FY26-27');
  });

  it('enforces IST quiet hours, Sundays, and festival blocked dates', () => {
    // 2026-12-01 is Tuesday. 04:30 UTC = 10:00 IST (inside 09:30-19:30)
    expect(isWithinSendWindowIST(new Date('2026-12-01T04:30:00Z'))).toBe(true);
    // 03:30 UTC = 09:00 IST (before 09:30)
    expect(isWithinSendWindowIST(new Date('2026-12-01T03:30:00Z'))).toBe(false);
    // Festival blocked date
    expect(isWithinSendWindowIST(new Date('2026-12-01T04:30:00Z'), '09:30', '19:30', true, ['2026-12-01'])).toBe(
      false
    );
    // 2026-12-06 is Sunday
    expect(isWithinSendWindowIST(new Date('2026-12-06T06:00:00Z'))).toBe(false);
  });
});

describe('Meta Templates & Compliance Guardrails', () => {
  it('ships all 15 Utility templates (10 EN/TA retailer + 5 internal) passing Meta rules', () => {
    expect(CORE_UTILITY_TEMPLATES).toHaveLength(15);
    const retailerCount = CORE_UTILITY_TEMPLATES.filter((t) => t.audience === 'retailer').length;
    const internalCount = CORE_UTILITY_TEMPLATES.filter((t) => t.audience === 'internal').length;
    expect(retailerCount).toBe(10);
    expect(internalCount).toBe(5);

    for (const tpl of CORE_UTILITY_TEMPLATES) {
      const lint = lintMetaUtilityTemplate(tpl);
      expect(lint.errors, `Template ${tpl.name} (${tpl.language}) errors`).toEqual([]);
      expect(lint.valid).toBe(true);
    }
  });

  it('rejects promotional wording to prevent Utility -> Marketing reclassification', () => {
    const bad = structuredClone(CORE_UTILITY_TEMPLATES[0]);
    const bodyComp = bad.components.find((c) => c.type === 'BODY')!;
    bodyComp.text += ' Special 10% discount offer if you order today!';
    const lint = lintMetaUtilityTemplate(bad);
    expect(lint.valid).toBe(false);
    expect(lint.errors.length).toBeGreaterThan(0);
  });
});

describe('Crypto, Webhook Signatures & Cost Accounting', () => {
  it('verifies Meta X-Hub-Signature-256 HMAC and rejects tampered payloads', () => {
    const secret = 'test_app_secret_123';
    const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');

    expect(verifyMetaWebhookSignature(raw, sig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(raw + ' ', sig, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(raw, null, secret)).toBe(false);
  });

  it('encrypts and decrypts tenant secrets with AES-256-GCM', () => {
    const key = crypto.randomBytes(32).toString('base64');
    const token = 'EAAGm0PX4ZCpsBA...';
    const cipher = encryptSecret(token, key);
    expect(cipher).not.toContain(token);
    expect(decryptSecret(cipher, key)).toBe(token);
  });

  it('calculates exact India delivered message pricing from Meta status webhook', () => {
    expect(calculateIndiaMessageCostInr({ billable: true, category: 'utility' })).toBe(0.115);
    expect(calculateIndiaMessageCostInr({ billable: true, category: 'marketing' })).toBe(0.8631);
    expect(calculateIndiaMessageCostInr({ billable: false, category: 'utility' })).toBe(0);
    expect(calculateIndiaMessageCostInr({ billable: true, category: 'service' })).toBe(0);
  });

  it('classifies STOP, YES QR opt-in, and bilingual quick replies accurately', () => {
    expect(classifyInboundMessageIntent('YES')).toEqual({ type: 'consent_yes' });
    expect(classifyInboundMessageIntent('stop')).toEqual({ type: 'opt_out' });
    expect(classifyInboundMessageIntent('Paying today')).toEqual({ type: 'promise_today' });
    expect(classifyInboundMessageIntent('இன்று செலுத்துவேன்')).toEqual({ type: 'promise_today' });
    expect(classifyInboundMessageIntent('இந்த வாரம் தருவேன்')).toEqual({ type: 'promise_this_week' });
    expect(classifyInboundMessageIntent('உதவி / செலுத்தினேன்')).toEqual({ type: 'need_help' });
  });
});

describe('ERP Import Parser (Tally, Busy, CSV)', () => {
  it('parses Indian Dr/Cr strings and Tally DD-MMM-YY dates', () => {
    expect(parseIndianAmount('1,25,000.00 Dr')).toEqual({ value: 125000, isCredit: false });
    expect(parseIndianAmount('5,000 Cr')).toEqual({ value: -5000, isCredit: true });
    expect(parseIndianDate('14-Nov-26')?.toISOString().slice(0, 10)).toBe('2026-11-14');
    expect(parseIndianDate('01/12/2026')?.toISOString().slice(0, 10)).toBe('2026-12-01');
  });

  it('handles Tally hierarchical exports and flags bad rows without crashing', async () => {
    const csv = [
      'Date,Ref. No.,Party Name,Phone,Pending Amount',
      ',,Sri Murugan Stores,9876543210,"73,200.00 Dr"',
      '14-Nov-26,INV-101,,,"48,200.00 Dr"',
      '20-Nov-26,INV-102,,,"25,000.00 Dr"',
      '21-Nov-26,INV-103,Bad Phone Trader,12345,"10,000.00 Dr"',
      '20-Nov-26,INV-102,Sri Murugan Stores,9876543210,"25,000.00 Dr"',
      ',,Grand Total,,"83,200.00 Dr"',
    ].join('\n');

    const res = await parseOutstandingFile({
      buffer: new TextEncoder().encode(csv),
      fileName: 'tally_outstanding.csv',
    });

    expect(res.erpDetected).toBe('tally');
    expect(res.validRows).toHaveLength(2);
    expect(res.validRows[0]).toMatchObject({
      customerName: 'Sri Murugan Stores',
      normalizedPhone: '919876543210',
      invoiceNo: 'INV-101',
      fiscalYear: 'FY26-27',
      balance: 48200,
    });
    expect(res.invalidRows).toHaveLength(2);
    expect(res.invalidRows[0].reasons[0]).toContain('Invalid Indian mobile number');
    expect(res.invalidRows[1].reasons[0]).toContain('Duplicate invoice');
  });
});

describe('Invoice Status Derivation & Role Scoping', () => {
  it('derives open, partly_paid, paid, and preserves disputed when balance remains', () => {
    expect(deriveInvoiceStatus(null, 10000, 0, 0)).toBe('open');
    expect(deriveInvoiceStatus('open', 10000, 4000, 0)).toBe('partly_paid');
    expect(deriveInvoiceStatus('open', 10000, 9000, 1000)).toBe('paid');
    expect(deriveInvoiceStatus('disputed', 10000, 2000, 0)).toBe('disputed');
    expect(deriveInvoiceStatus('disputed', 10000, 10000, 0)).toBe('paid');
  });

  it('scopes Salesman strictly to assigned customers while Owner/Accountant see entire org', () => {
    const baseCtx: Omit<TenantStaffContext, 'role'> = {
      authUserId: 'auth-1',
      staffUserId: 'staff-99',
      orgId: 'org-42',
      orgName: 'Madurai Traders',
      whatsappNumber: '919876543210',
      staleLimitDays: 7,
      name: 'Senthil',
    };

    expect(customerScopeWhere({ ...baseCtx, role: 'salesman' })).toEqual({
      orgId: 'org-42',
      salesmanId: 'staff-99',
    });
    expect(customerScopeWhere({ ...baseCtx, role: 'owner' })).toEqual({ orgId: 'org-42' });
    expect(customerScopeWhere({ ...baseCtx, role: 'accountant' })).toEqual({ orgId: 'org-42' });
  });
});

describe('Phase 2: Razorpay Webhook Signature & Day-1 Baseline Math', () => {
  it('verifies Razorpay HMAC-SHA256 webhook signatures securely', () => {
    const secret = 'rzp_wh_secret_123';
    const body = JSON.stringify({ event: 'payment_link.paid' });
    const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

    expect(verifyRazorpaySignature(body, sig, secret)).toBe(true);
    expect(verifyRazorpaySignature(body + '!', sig, secret)).toBe(false);
    expect(verifyRazorpaySignature(body, null, secret)).toBe(false);
  });

  it('computes balance-weighted average days late accurately for Day-1 Baseline', () => {
    const asOf = new Date('2026-12-01T00:00:00Z');
    const metrics = computeBaselineMetrics(
      [
        // 10,000 overdue by 10 days -> weight 100,000
        { customerId: 'c1', balance: 10000, dueDate: new Date('2026-11-21T00:00:00Z') },
        // 30,000 overdue by 30 days -> weight 900,000
        { customerId: 'c2', balance: 30000, dueDate: new Date('2026-11-01T00:00:00Z') },
        // Not overdue yet -> excluded from overdue baseline
        { customerId: 'c3', balance: 50000, dueDate: new Date('2026-12-05T00:00:00Z') },
      ],
      asOf
    );

    expect(metrics.totalOverdue).toBe(40000);
    expect(metrics.overdueCustomers).toBe(2);
    // (100,000 + 900,000) / 40,000 = 25.00
    expect(metrics.avgDaysLate).toBe(25);
  });
});

describe('Phase 3: Chase Priority, 7-Day Attribution & Bilingual Statement PDF', () => {
  it('ranks broken promises higher and discounts future pending promises', () => {
    const overdueBroken = computeChasePriorityScore({
      balance: 20000,
      maxDaysLate: 10,
      brokenPromiseCount: 1,
      hasFuturePromise: false,
    });
    const overdueFuturePromise = computeChasePriorityScore({
      balance: 20000,
      maxDaysLate: 10,
      brokenPromiseCount: 0,
      hasFuturePromise: true,
    });

    expect(overdueBroken).toBe(250000);
    expect(overdueFuturePromise).toBe(100000);
    expect(overdueBroken).toBeGreaterThan(overdueFuturePromise);
  });

  it('attributes "Paid within 7 days of a reminder" without double counting multiple reminders', () => {
    const res = computePaidWithin7Days({
      payments: [
        {
          id: 'pay-1',
          customerId: 'cust-1',
          amount: 15000,
          date: new Date('2026-12-10T00:00:00Z'),
          mode: 'upi',
          viaLink: false,
        },
        {
          id: 'pay-2',
          customerId: 'cust-2',
          amount: 9000,
          date: new Date('2026-12-20T00:00:00Z'),
          mode: 'cash',
          viaLink: false,
        },
        {
          id: 'pay-3-cn',
          customerId: 'cust-1',
          amount: 5000,
          date: new Date('2026-12-10T00:00:00Z'),
          mode: 'credit_note',
          viaLink: false,
        },
      ],
      deliveredReminders: [
        // Two reminders within 7 days for cust-1 must still count pay-1 ONCE
        { customerId: 'cust-1', sentAt: new Date('2026-12-05T05:00:00Z') },
        { customerId: 'cust-1', sentAt: new Date('2026-12-08T05:00:00Z') },
        // Reminder 15 days prior for cust-2 -> outside 7-day window
        { customerId: 'cust-2', sentAt: new Date('2026-12-01T05:00:00Z') },
      ],
    });

    expect(res).toEqual({ amount: 15000, count: 1 });
  });

  it('generates a valid Tamil + English Statement PDF buffer with Noto Sans Tamil', async () => {
    const pdf = await generateCustomerStatementPdf({
      orgName: 'மதுரை அக்ரோ டிரேடர்ஸ்',
      orgPhone: '+919876543210',
      orgUpiId: 'madurai@icici',
      customerName: 'ஸ்ரீ முருகன் ஸ்டோர்ஸ்',
      customerPhone: '+919443123456',
      customerArea: 'Anna Nagar',
      language: 'ta',
      asOfDate: '2026-12-01',
      openInvoices: [
        {
          number: 'INV-101',
          date: '2026-11-01',
          dueDate: '2026-11-15',
          amount: 48200,
          paid: 0,
          balance: 48200,
          status: 'open',
        },
      ],
      recentPayments: [
        { date: '2026-11-25', mode: 'upi', reference: 'UTR12345', amount: 10000 },
      ],
    });

    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(2000);
  });
});
