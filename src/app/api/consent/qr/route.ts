import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';
import { handleApiError, requireStaffContext } from '@/lib/tenant-context';

/**
 * Generates printable SVG QR code opening wa.me/<merchant_number>?text=YES
 * plus returns unmatched QR senders for accountant review.
 */
export async function GET() {
  try {
    const ctx = await requireStaffContext();
    const prisma = getPrisma();

    const org = await prisma.organization.findUnique({
      where: { id: ctx.orgId },
      select: { name: true, whatsappNumber: true, ownerPhone: true },
    });

    const targetDigits =
      normalizeIndianPhone(org?.whatsappNumber ?? org?.ownerPhone ?? '') ??
      (org?.whatsappNumber ?? org?.ownerPhone ?? '').replace(/\D/g, '');

    const waLink = targetDigits ? `https://wa.me/${targetDigits}?text=YES` : null;
    const qrSvg = waLink
      ? await QRCode.toString(waLink, {
          type: 'svg',
          margin: 2,
          width: 220,
          color: { dark: '#14211D', light: '#FFFFFF' },
        })
      : null;

    const unmatchedLeads =
      ctx.role === 'owner' || ctx.role === 'accountant'
        ? await prisma.unmatchedConsentLead.findMany({
            where: { orgId: ctx.orgId, resolvedCustomerId: null },
            orderBy: { createdAt: 'desc' },
            take: 50,
          })
        : [];

    return NextResponse.json({
      orgName: org?.name ?? ctx.orgName,
      whatsappNumber: org?.whatsappNumber ?? null,
      waLink,
      qrSvg,
      unmatchedLeads,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
