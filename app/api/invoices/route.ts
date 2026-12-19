import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
  sanitizeInvoiceForRole,
} from '@/lib/auth';
import {
  postCreditOrDebitNote,
  postSaleInvoice,
} from '@/lib/accounting/AccountingService';
import {
  signBranchInvoice,
  submitBranchInvoiceToZatca,
} from '@/lib/zatca/ZatcaBranchService';
import { enqueueB2CReporting } from '@/lib/zatca/ZatcaQueueService';
import {
  createAdjustmentNoteSchema,
  createSaleInvoiceSchema,
} from '@/lib/validation/invoices';
import { dispatchWebhookEvent } from '@/lib/webhooks/dispatcher';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const invoiceType = request.nextUrl.searchParams.get('invoiceType');
    const zatcaStatus = request.nextUrl.searchParams.get('zatcaStatus');
    const search = (request.nextUrl.searchParams.get('search') || '').trim();

    const invoices = await prisma.invoice.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(invoiceType && invoiceType !== 'ALL' ? { invoiceType } : {}),
        ...(zatcaStatus && zatcaStatus !== 'ALL' ? { zatcaStatus } : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search, mode: 'insensitive' } },
                { zatcaUUID: { contains: search, mode: 'insensitive' } },
                { customer: { name: { contains: search, mode: 'insensitive' } } },
                { vehicle: { vin: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        vehicle: {
          select: {
            id: true,
            vin: true,
            make: true,
            model: true,
            year: true,
            condition: true,
            ownershipType: true,
            originalPurchasePrice: true,
            capitalizedExpenses: true,
          },
        },
        customer: true,
        supplier: true,
        salesRep: { select: { id: true, name: true } },
        payments: { orderBy: { paymentDate: 'desc' } },
      },
      orderBy: { issueDate: 'desc' },
    });

    const sanitized = invoices.map((inv) =>
      sanitizeInvoiceForRole(inv as unknown as Record<string, unknown>, scope.effectiveRole)
    );

    return NextResponse.json(sanitized);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);

    const branchId = scope.activeBranchId as number;

    const createdInvoice = await prisma.$transaction(async (tx) => {
      if (body.invoiceType === 'CREDIT_NOTE' || body.invoiceType === 'DEBIT_NOTE') {
        requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
        const noteInput = createAdjustmentNoteSchema.parse(body);
        const noteRes = await postCreditOrDebitNote(tx, {
          branchId,
          originalInvoiceId: noteInput.originalInvoiceId,
          noteType: noteInput.invoiceType,
          reason: noteInput.reason,
          amount: noteInput.amount,
          cashAccountId: noteInput.cashAccountId ?? null,
          createdById: scope.userId,
        });

        await logAudit(tx, {
          userId: scope.userId,
          branchId,
          action: `CREATE_${noteInput.invoiceType}`,
          entity: 'Invoice',
          entityId: noteRes.noteInvoice.id,
          after: { invoiceNumber: noteRes.noteInvoice.invoiceNumber },
          ipAddress: scope.ipAddress,
        });

        return noteRes.noteInvoice;
      }

      const saleInput = createSaleInvoiceSchema.parse(body);

      // Resolve or auto-create customer if customerName is provided inline
      let customerId: number | null = saleInput.customerId ?? null;
      if (!customerId && saleInput.customerName) {
        const cust = await tx.customer.create({
          data: {
            name: saleInput.customerName,
            customerType: saleInput.customerTaxId?.length === 15 ? 'COMPANY' : 'INDIVIDUAL',
            taxId: saleInput.customerTaxId || null,
            phone: saleInput.customerPhone || null,
            address: saleInput.customerAddress || null,
          },
        });
        customerId = cust.id;
      }

      const saleRes = await postSaleInvoice(tx, {
        branchId,
        vehicleId: saleInput.vehicleId,
        customerId,
        salesRepId: saleInput.salesRepId ?? scope.userId,
        salePrice: saleInput.salePrice,
        vatScheme: saleInput.vatScheme,
        vatRate: saleInput.vatRate ?? '0.15',
        paymentMethod: saleInput.paymentMethod,
        cashAccountId: saleInput.cashAccountId ?? null,
        applyDepositId: saleInput.applyDepositId ?? null,
        tradeInAppraisalId: saleInput.tradeInAppraisalId ?? null,
        addOns: saleInput.addOns,
        commissionRate: saleInput.commissionRate ?? '0',
        createdById: scope.userId,
      });

      if (saleInput.bankApprovalId) {
        await tx.bankApproval.updateMany({
          where: { id: saleInput.bankApprovalId, branchId },
          data: { status: 'INVOICED', invoiceId: saleRes.invoice.id },
        });
      }

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_SALE_INVOICE',
        entity: 'Invoice',
        entityId: saleRes.invoice.id,
        after: {
          invoiceNumber: saleRes.invoice.invoiceNumber,
          totalAmount: saleRes.invoice.totalAmount.toString(),
          vatScheme: saleRes.invoice.vatScheme,
        },
        ipAddress: scope.ipAddress,
      });

      return saleRes.invoice;
    });

    // ZATCA Phase 2 Processing:
    // B2B -> Synchronous Clearance
    // B2C -> Asynchronous Reporting Queue (BullMQ or DB Fallback)
    let zatcaResult: unknown = null;
    try {
      if (createdInvoice.zatcaSubType === 'B2B_STANDARD') {
        await signBranchInvoice(createdInvoice.id);
        zatcaResult = await submitBranchInvoiceToZatca(createdInvoice.id);
      } else {
        zatcaResult = await enqueueB2CReporting(createdInvoice.id, branchId);
      }
    } catch (zErr) {
      console.error('[ZATCA Dispatch Error]', zErr);
      zatcaResult = {
        success: false,
        error: zErr instanceof Error ? zErr.message : String(zErr),
      };
    }

    const fresh = await prisma.invoice.findUnique({
      where: { id: createdInvoice.id },
      include: {
        branch: true,
        vehicle: true,
        customer: true,
        salesRep: { select: { id: true, name: true } },
        addOns: { include: { product: true } },
      },
    });

    if (fresh?.vehicleId && createdInvoice.invoiceType.startsWith('SALE_')) {
      void dispatchWebhookEvent('vehicle.sold', {
        vehicleId: fresh.vehicleId,
        invoiceId: fresh.id,
        invoiceNumber: fresh.invoiceNumber,
        branchId: fresh.branchId,
        totalAmount: fresh.totalAmount.toString(),
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        invoice: sanitizeInvoiceForRole(
          fresh as unknown as Record<string, unknown>,
          scope.effectiveRole
        ),
        zatca: zatcaResult,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
