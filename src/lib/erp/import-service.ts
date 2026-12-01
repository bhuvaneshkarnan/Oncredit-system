import type { ImportPreviewResult } from '@/lib/erp/import-parser';
import { getPrisma } from '@/lib/prisma';
import { ApiHttpError, type TenantStaffContext } from '@/lib/tenant-context';

export interface MissingInvoiceCandidate {
  id: string;
  number: string;
  fiscalYear: string;
  customerName: string;
  balance: number;
  dueDate: string;
}

interface InvoiceRollbackState {
  id: string;
  amount: string;
  paid: string;
  balance: string;
  status: string;
  lastSeenImportId: string | null;
}

interface ImportRollbackSnapshot {
  createdInvoiceIds: string[];
  updatedInvoices: InvoiceRollbackState[];
  closedMissingInvoices: InvoiceRollbackState[];
}

/**
 * Checks which currently-open invoices in the DB are NOT present in the uploaded file,
 * preventing accidental silent closure when an accountant uploads a partial/filtered export.
 */
export async function findMissingOpenInvoices(
  orgId: string,
  preview: ImportPreviewResult
): Promise<MissingInvoiceCandidate[]> {
  const prisma = getPrisma();
  const importedKeys = new Set(
    preview.validRows.map((r) => `${r.invoiceNo.toLowerCase()}::${r.fiscalYear}`)
  );

  const openInvoices = await prisma.invoice.findMany({
    where: {
      orgId,
      status: { in: ['open', 'partly_paid'] },
    },
    include: {
      customer: { select: { name: true } },
    },
    orderBy: { dueDate: 'asc' },
  });

  return openInvoices
    .filter((inv) => !importedKeys.has(`${inv.number.toLowerCase()}::${inv.fiscalYear}`))
    .map((inv) => ({
      id: inv.id,
      number: inv.number,
      fiscalYear: inv.fiscalYear,
      customerName: inv.customer.name,
      balance: Number(inv.balance),
      dueDate: inv.dueDate.toISOString().slice(0, 10),
    }));
}

export function deriveInvoiceStatus(
  currentStatus: string | null,
  amount: number,
  paid: number,
  creditNoteAmount: number
): string {
  const balance = Math.max(amount - paid - creditNoteAmount, 0);
  if (currentStatus === 'disputed' && balance > 0) return 'disputed';
  if (balance <= 0) return 'paid';
  if (paid > 0 || creditNoteAmount > 0) return 'partly_paid';
  return 'open';
}

export async function commitImportBatch(params: {
  ctx: TenantStaffContext;
  fileName: string;
  preview: ImportPreviewResult;
  closeMissingInvoices: boolean;
  ownerConfirmedBulkConsent?: boolean;
  bulkConsentSourceNote?: string;
}) {
  const { ctx, fileName, preview, closeMissingInvoices, ownerConfirmedBulkConsent, bulkConsentSourceNote } =
    params;
  const prisma = getPrisma();

  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.importBatch.create({
        data: {
          orgId: ctx.orgId,
          fileName,
          erpType: preview.erpDetected,
          rowsTotal: preview.rowsTotal,
          rowsOk: preview.validRows.length,
          rowsFailed: preview.invalidRows.length,
          errorSummary: JSON.parse(JSON.stringify(preview.invalidRows)),
          createdById: ctx.staffUserId,
        },
      });

      const staffList = await tx.staffUser.findMany({
        where: { orgId: ctx.orgId, active: true },
        select: { id: true, name: true },
      });
      const salesmanByName = new Map(staffList.map((s) => [s.name.trim().toLowerCase(), s.id]));

      const existingCustomers = await tx.customer.findMany({
        where: { orgId: ctx.orgId },
        select: { id: true, normalizedPhone: true, consentStatus: true, area: true, salesmanId: true },
      });
      const customerByPhone = new Map(
        existingCustomers
          .filter((c) => c.normalizedPhone)
          .map((c) => [c.normalizedPhone!, c])
      );

      const existingInvoices = await tx.invoice.findMany({
        where: { orgId: ctx.orgId },
        select: {
          id: true,
          number: true,
          fiscalYear: true,
          amount: true,
          paid: true,
          creditNoteAmount: true,
          balance: true,
          status: true,
          lastSeenImportId: true,
        },
      });
      const invoiceByKey = new Map(
        existingInvoices.map((inv) => [`${inv.number.toLowerCase()}::${inv.fiscalYear}`, inv])
      );

      const snapshot: ImportRollbackSnapshot = {
        createdInvoiceIds: [],
        updatedInvoices: [],
        closedMissingInvoices: [],
      };

      const seenInvoiceIds = new Set<string>();
      let customersCreated = 0;
      let invoicesCreated = 0;
      let invoicesUpdated = 0;

      for (const row of preview.validRows) {
        if (!row.normalizedPhone) continue;

        let cust = customerByPhone.get(row.normalizedPhone);
        const matchedSalesmanId = row.salesman
          ? salesmanByName.get(row.salesman.trim().toLowerCase()) ?? null
          : null;

        if (!cust) {
          const shouldConsent = Boolean(ownerConfirmedBulkConsent);
          const createdCust = await tx.customer.create({
            data: {
              orgId: ctx.orgId,
              name: row.customerName,
              phone: row.phoneRaw,
              normalizedPhone: row.normalizedPhone,
              area: row.area ?? null,
              salesmanId: matchedSalesmanId,
              consentStatus: shouldConsent ? 'consented' : 'unknown',
              consentDate: shouldConsent ? new Date() : null,
              consentSource: shouldConsent ? 'bulk_upload' : null,
            },
            select: { id: true, normalizedPhone: true, consentStatus: true, area: true, salesmanId: true },
          });
          cust = createdCust;
          customerByPhone.set(row.normalizedPhone, createdCust);
          customersCreated += 1;

          if (shouldConsent) {
            await tx.consentLog.create({
              data: {
                orgId: ctx.orgId,
                customerId: createdCust.id,
                status: 'consented',
                source: 'bulk_upload',
                recordedById: ctx.staffUserId,
                note: bulkConsentSourceNote?.trim() || 'Owner confirmed bulk import consent',
              },
            });
          }
        } else if ((row.area && !cust.area) || (matchedSalesmanId && !cust.salesmanId)) {
          await tx.customer.update({
            where: { id: cust.id },
            data: {
              ...(row.area && !cust.area ? { area: row.area } : {}),
              ...(matchedSalesmanId && !cust.salesmanId ? { salesmanId: matchedSalesmanId } : {}),
            },
          });
        }

        const invKey = `${row.invoiceNo.toLowerCase()}::${row.fiscalYear}`;
        const existingInv = invoiceByKey.get(invKey);

        if (existingInv) {
          snapshot.updatedInvoices.push({
            id: existingInv.id,
            amount: existingInv.amount.toString(),
            paid: existingInv.paid.toString(),
            balance: existingInv.balance.toString(),
            status: existingInv.status,
            lastSeenImportId: existingInv.lastSeenImportId,
          });

          const creditNote = Number(existingInv.creditNoteAmount);
          const nextBalance = Math.max(row.amount - row.paid - creditNote, 0);
          const nextStatus = deriveInvoiceStatus(existingInv.status, row.amount, row.paid, creditNote);

          await tx.invoice.update({
            where: { id: existingInv.id },
            data: {
              date: new Date(`${row.invoiceDate}T00:00:00.000Z`),
              dueDate: new Date(`${row.dueDate}T00:00:00.000Z`),
              amount: row.amount,
              paid: row.paid,
              balance: nextBalance,
              status: nextStatus,
              lastSeenImportId: batch.id,
            },
          });
          seenInvoiceIds.add(existingInv.id);
          invoicesUpdated += 1;
        } else {
          const nextBalance = Math.max(row.amount - row.paid, 0);
          const nextStatus = deriveInvoiceStatus(null, row.amount, row.paid, 0);

          const createdInv = await tx.invoice.create({
            data: {
              orgId: ctx.orgId,
              customerId: cust.id,
              number: row.invoiceNo,
              fiscalYear: row.fiscalYear,
              date: new Date(`${row.invoiceDate}T00:00:00.000Z`),
              dueDate: new Date(`${row.dueDate}T00:00:00.000Z`),
              amount: row.amount,
              paid: row.paid,
              balance: nextBalance,
              status: nextStatus,
              sourceImportId: batch.id,
              lastSeenImportId: batch.id,
            },
            select: {
              id: true,
              number: true,
              fiscalYear: true,
              amount: true,
              paid: true,
              creditNoteAmount: true,
              balance: true,
              status: true,
              lastSeenImportId: true,
            },
          });
          invoiceByKey.set(invKey, createdInv);
          snapshot.createdInvoiceIds.push(createdInv.id);
          seenInvoiceIds.add(createdInv.id);
          invoicesCreated += 1;
        }
      }

      let missingInvoicesClosed = 0;
      if (closeMissingInvoices) {
        const toClose = existingInvoices.filter(
          (inv) => ['open', 'partly_paid'].includes(inv.status) && !seenInvoiceIds.has(inv.id)
        );
        for (const inv of toClose) {
          snapshot.closedMissingInvoices.push({
            id: inv.id,
            amount: inv.amount.toString(),
            paid: inv.paid.toString(),
            balance: inv.balance.toString(),
            status: inv.status,
            lastSeenImportId: inv.lastSeenImportId,
          });
          const settledPaid = Math.max(Number(inv.amount) - Number(inv.creditNoteAmount), 0);
          await tx.invoice.update({
            where: { id: inv.id },
            data: {
              paid: settledPaid,
              balance: 0,
              status: 'paid',
            },
          });
          missingInvoicesClosed += 1;
        }
      }

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'import.committed',
          objectType: 'import',
          objectId: batch.id,
          metadata: JSON.parse(
            JSON.stringify({
              fileName,
              customersCreated,
              invoicesCreated,
              invoicesUpdated,
              missingInvoicesClosed,
              rollbackSnapshot: snapshot,
            })
          ),
        },
      });

      return {
        importId: batch.id,
        customersCreated,
        invoicesCreated,
        invoicesUpdated,
        missingInvoicesClosed,
        rowsFailed: preview.invalidRows.length,
      };
    },
    { timeout: 30_000 }
  );
}

export async function undoImportBatch(ctx: TenantStaffContext, importId: string) {
  const prisma = getPrisma();

  const latestActive = await prisma.importBatch.findFirst({
    where: { orgId: ctx.orgId, undoneAt: null },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });

  if (!latestActive) {
    throw new ApiHttpError(404, 'No active import found to undo.');
  }
  if (latestActive.id !== importId) {
    throw new ApiHttpError(400, 'Only the most recent import can be undone.');
  }

  const logEntry = await prisma.activityLog.findFirst({
    where: {
      orgId: ctx.orgId,
      action: 'import.committed',
      objectType: 'import',
      objectId: importId,
    },
    orderBy: { createdAt: 'desc' },
  });

  const snapshot = (logEntry?.metadata as { rollbackSnapshot?: ImportRollbackSnapshot } | null)
    ?.rollbackSnapshot;
  if (!snapshot) {
    throw new ApiHttpError(400, 'Rollback snapshot missing for this import.');
  }

  return prisma.$transaction(
    async (tx) => {
      for (const prev of [...snapshot.updatedInvoices, ...snapshot.closedMissingInvoices]) {
        await tx.invoice.updateMany({
          where: { id: prev.id, orgId: ctx.orgId },
          data: {
            amount: prev.amount,
            paid: prev.paid,
            balance: prev.balance,
            status: prev.status,
            lastSeenImportId: prev.lastSeenImportId,
          },
        });
      }

      let deletedCount = 0;
      if (snapshot.createdInvoiceIds.length > 0) {
        const deleted = await tx.invoice.deleteMany({
          where: {
            id: { in: snapshot.createdInvoiceIds },
            orgId: ctx.orgId,
            payments: { none: {} },
            allocations: { none: {} },
          },
        });
        deletedCount = deleted.count;
      }

      await tx.importBatch.update({
        where: { id: importId },
        data: {
          undoneAt: new Date(),
          undoneById: ctx.staffUserId,
        },
      });

      await tx.activityLog.create({
        data: {
          orgId: ctx.orgId,
          actorUserId: ctx.staffUserId,
          actorRole: ctx.role,
          action: 'import.undone',
          objectType: 'import',
          objectId: importId,
          metadata: {
            restoredUpdated: snapshot.updatedInvoices.length,
            reopenedMissing: snapshot.closedMissingInvoices.length,
            deletedCreated: deletedCount,
          },
        },
      });

      return {
        ok: true,
        importId,
        restoredUpdated: snapshot.updatedInvoices.length,
        reopenedMissing: snapshot.closedMissingInvoices.length,
        deletedCreated: deletedCount,
      };
    },
    { timeout: 30_000 }
  );
}
