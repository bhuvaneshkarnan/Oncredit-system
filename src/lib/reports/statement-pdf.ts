import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatINR } from '@/lib/format';

export interface StatementPdfInput {
  orgName: string;
  orgPhone?: string | null;
  orgUpiId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerArea?: string | null;
  language: 'en' | 'ta';
  asOfDate: string;
  openInvoices: Array<{
    number: string;
    date: string;
    dueDate: string;
    amount: number;
    paid: number;
    balance: number;
    status: string;
  }>;
  recentPayments: Array<{
    date: string;
    mode: string;
    reference: string | null;
    amount: number;
  }>;
}

function resolveFontPath(fileName: string): string | null {
  const candidate = path.join(process.cwd(), 'src', 'assets', 'fonts', fileName);
  return fs.existsSync(candidate) ? candidate : null;
}

function containsTamilScript(text: string): boolean {
  return /[\u0B80-\u0BFF]/.test(text);
}

/**
 * Generates a lightweight server-side PDF Statement of Account bundled with Noto Sans & Noto Sans Tamil
 * (runs cleanly in Vercel serverless functions with zero headless browser dependency).
 */
export async function generateCustomerStatementPdf(input: StatementPdfInput): Promise<Buffer> {
  const latinFont = resolveFontPath('NotoSans-Regular.ttf');
  const tamilFont = resolveFontPath('NotoSansTamil-Regular.ttf');

  const doc = new PDFDocument({
    size: 'A4',
    margin: 42,
    ...(latinFont ? { font: latinFont } : {}),
  });

  if (latinFont) doc.registerFont('NotoLatin', latinFont);
  if (tamilFont) doc.registerFont('NotoTamil', tamilFont);

  const chunks: Buffer[] = [];
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const useFontForText = (text: string) => {
    if (containsTamilScript(text) && tamilFont) {
      doc.font('NotoTamil');
    } else if (latinFont) {
      doc.font('NotoLatin');
    }
  };

  const totalOpenBalance = input.openInvoices.reduce((s, i) => s + i.balance, 0);
  const isTamil = input.language === 'ta';

  // Header
  useFontForText(input.orgName);
  doc.fontSize(16).fillColor('#14211D').text(input.orgName);
  doc.fontSize(9).fillColor('#52605B');
  if (latinFont) doc.font('NotoLatin');
  doc.text(
    [
      input.orgPhone ? `WhatsApp: ${input.orgPhone}` : null,
      input.orgUpiId ? `UPI ID: ${input.orgUpiId}` : null,
    ]
      .filter(Boolean)
      .join('   |   ') || 'Statement of Account'
  );

  doc.moveDown(0.8);
  doc.moveTo(42, doc.y).lineTo(553, doc.y).strokeColor('#E2E0D8').stroke();
  doc.moveDown(0.8);

  // Title & Customer info
  const titleText = isTamil ? 'கணக்கு அறிக்கை (Statement of Account)' : 'Statement of Account';
  useFontForText(titleText);
  doc.fontSize(13).fillColor('#0E7C5B').text(titleText);
  doc.moveDown(0.4);

  useFontForText(input.customerName);
  doc.fontSize(11).fillColor('#14211D').text(input.customerName);
  if (latinFont) doc.font('NotoLatin');
  doc.fontSize(9).fillColor('#52605B').text(
    `Phone: ${input.customerPhone ?? '—'}${input.customerArea ? `   |   Area: ${input.customerArea}` : ''}   |   As of: ${input.asOfDate}`
  );

  doc.moveDown(0.8);
  doc.roundedRect(42, doc.y, 511, 36, 4).fill('#F8F7F4');
  const boxY = doc.y + 10;
  doc.fillColor('#52605B').fontSize(9).text('Total Open Balance:', 54, boxY);
  doc
    .fillColor('#14211D')
    .fontSize(13)
    .text(formatINR(totalOpenBalance), 350, boxY - 2, { width: 190, align: 'right' });

  doc.y = boxY + 34;

  // Open Invoices Table
  doc.fillColor('#14211D').fontSize(11).text('Open Invoices', 42, doc.y);
  doc.moveDown(0.4);

  if (input.openInvoices.length === 0) {
    doc.fontSize(9).fillColor('#52605B').text('No open invoices.');
  } else {
    const startY = doc.y;
    doc.fontSize(8).fillColor('#52605B');
    doc.text('Invoice No', 42, startY);
    doc.text('Date', 150, startY);
    doc.text('Due Date', 220, startY);
    doc.text('Amount', 295, startY, { width: 75, align: 'right' });
    doc.text('Paid', 380, startY, { width: 75, align: 'right' });
    doc.text('Balance', 465, startY, { width: 88, align: 'right' });
    doc.moveDown(0.4);
    doc.moveTo(42, doc.y).lineTo(553, doc.y).strokeColor('#E2E0D8').stroke();

    for (const inv of input.openInvoices) {
      if (doc.y > 740) doc.addPage();
      const rowY = doc.y + 4;
      doc.fontSize(8.5).fillColor('#14211D');
      useFontForText(inv.number);
      doc.text(inv.number, 42, rowY, { width: 105 });
      if (latinFont) doc.font('NotoLatin');
      doc.text(inv.date, 150, rowY);
      doc.text(inv.dueDate, 220, rowY);
      doc.text(formatINR(inv.amount), 295, rowY, { width: 75, align: 'right' });
      doc.text(formatINR(inv.paid), 380, rowY, { width: 75, align: 'right' });
      doc.text(formatINR(inv.balance), 465, rowY, { width: 88, align: 'right' });
      doc.y = rowY + 14;
    }
  }

  // Recent Payments
  doc.moveDown(1);
  if (doc.y > 700) doc.addPage();
  if (latinFont) doc.font('NotoLatin');
  doc.fillColor('#14211D').fontSize(11).text('Recent Payments', 42, doc.y);
  doc.moveDown(0.4);

  if (input.recentPayments.length === 0) {
    doc.fontSize(9).fillColor('#52605B').text('No recorded payments yet.');
  } else {
    for (const p of input.recentPayments.slice(0, 12)) {
      if (doc.y > 750) doc.addPage();
      const rowY = doc.y + 2;
      doc
        .fontSize(8.5)
        .fillColor('#14211D')
        .text(`${p.date}   |   ${p.mode.toUpperCase()}   |   Ref: ${p.reference ?? '—'}`, 42, rowY, {
          width: 390,
        });
      doc.text(formatINR(p.amount), 450, rowY, { width: 103, align: 'right' });
      doc.y = rowY + 13;
    }
  }

  doc.end();
  return pdfPromise;
}
