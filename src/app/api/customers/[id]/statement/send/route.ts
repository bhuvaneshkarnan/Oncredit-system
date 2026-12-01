import { NextRequest, NextResponse } from 'next/server';
import { decryptSecret } from '@/lib/crypto';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { formatINR, getISTDateParts } from '@/lib/format';
import { uploadWhatsAppMediaPdf } from '@/lib/meta/client';
import { getPrisma } from '@/lib/prisma';
import { generateCustomerStatementPdf } from '@/lib/reports/statement-pdf';
import { ApiHttpError, customerScopeWhere, handleApiError, requireStaffContext } from '@/lib/tenant-context';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireStaffContext();
    const { id } = await context.params;
    const prisma = getPrisma();

    const [org, secret, customer] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: ctx.orgId },
        select: { name: true, phoneNumberId: true, whatsappNumber: true, ownerPhone: true, upiId: true },
      }),
      prisma.organizationSecret.findUnique({
        where: { orgId: ctx.orgId },
        select: { metaAccessTokenEnc: true },
      }),
      prisma.customer.findFirst({
        where: { id, ...customerScopeWhere(ctx) },
        include: {
          invoices: {
            where: { status: { in: ['open', 'partly_paid', 'disputed'] } },
            orderBy: { dueDate: 'asc' },
          },
          payments: { orderBy: { date: 'desc' }, take: 15 },
        },
      }),
    ]);

    if (!customer || !org) throw new ApiHttpError(404, 'Customer not found.');
    if (customer.consentStatus !== 'consented' || customer.optOut || !customer.normalizedPhone) {
      throw new ApiHttpError(400, 'Customer must be consented with a valid WhatsApp number.');
    }
    if (!org.phoneNumberId) {
      throw new ApiHttpError(400, 'Connect your WhatsApp Business number first.');
    }

    const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
    const accessToken =
      secret?.metaAccessTokenEnc && encKey
        ? decryptSecret(secret.metaAccessTokenEnc, encKey)
        : process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;
    if (!accessToken) {
      throw new ApiHttpError(400, 'Meta access token not available.');
    }

    const asOfDate = getISTDateParts(new Date()).isoDate;
    const totalBalance = customer.invoices.reduce((s, i) => s + Number(i.balance), 0);
    const fileName = `statement_${customer.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${asOfDate}.pdf`;

    const pdf = await generateCustomerStatementPdf({
      orgName: org.name,
      orgPhone: org.whatsappNumber ?? org.ownerPhone,
      orgUpiId: org.upiId,
      customerName: customer.name,
      customerPhone: customer.normalizedPhone,
      customerArea: customer.area,
      language: customer.language === 'ta' ? 'ta' : 'en',
      asOfDate,
      openInvoices: customer.invoices.map((i) => ({
        number: i.number,
        date: i.date.toISOString().slice(0, 10),
        dueDate: i.dueDate.toISOString().slice(0, 10),
        amount: Number(i.amount),
        paid: Number(i.paid),
        balance: Number(i.balance),
        status: i.status,
      })),
      recentPayments: customer.payments.map((p) => ({
        date: p.date.toISOString().slice(0, 10),
        mode: p.mode,
        reference: p.reference,
        amount: Number(p.amount),
      })),
    });

    const media = await uploadWhatsAppMediaPdf(org.phoneNumberId, pdf, fileName, accessToken);
    const lang = customer.language === 'ta' ? 'ta' : 'en';

    const sendRes = await defaultWhatsAppChannel.sendTemplate({
      phoneNumberId: org.phoneNumberId,
      accessToken,
      to: customer.normalizedPhone,
      templateName: 'boldlabs_statement_share',
      languageCode: lang,
      components: [
        {
          type: 'header',
          parameters: [
            {
              type: 'document',
              document: { id: media.id, filename: fileName },
            },
          ],
        },
        {
          type: 'body',
          parameters: [
            { type: 'text', text: customer.name },
            { type: 'text', text: org.name },
            { type: 'text', text: asOfDate },
            { type: 'text', text: formatINR(totalBalance, false) },
          ],
        },
      ],
    });

    await prisma.message.create({
      data: {
        orgId: ctx.orgId,
        customerId: customer.id,
        direction: 'outbound',
        templateName: 'boldlabs_statement_share',
        body: `Statement PDF sent (${asOfDate}): Rs. ${formatINR(totalBalance, false)}`,
        status: 'sent',
        providerId: sendRes.providerMessageId,
        sentAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true, providerMessageId: sendRes.providerMessageId });
  } catch (err) {
    return handleApiError(err);
  }
}
