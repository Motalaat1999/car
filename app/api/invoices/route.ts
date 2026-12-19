import { NextRequest, NextResponse } from 'next/server';
import { InvoiceType, ZatcaStatus } from '@prisma/client';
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
    const sp = request.nextUrl.searchParams;
    const invoiceType = sp.get('invoiceType');
    const zatcaStatus = sp.get('zatcaStatus');
    const search = (sp.get('search') || '').trim();
    const pageRaw = sp.get('page');
    const page = pageRaw ? Math.max(1, parseInt(pageRaw, 10) || 1) : null;
    const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '100', 10) || 100));

    const where = {
      branchId: { in: scope.branchFilterIds },
      ...(invoiceType && invoiceType !== 'ALL' ? { invoiceType: invoiceType as InvoiceType } : {}),
      ...(zatcaStatus && zatcaStatus !== 'ALL' ? { zatcaStatus: zatcaStatus as ZatcaStatus } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
              { zatcaUUID: { contains: search, mode: 'insensitive' as const } },
              { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              { vehicle: { vin: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const select = {
      id: true,
      branchId: true,
      invoiceNumber: true,
      invoiceType: true,
      zatcaSubType: true,
      zatcaStatus: true,
      zatcaUUID: true,
      zatcaQR: true,
      subtotal: true,
      vatAmount: true,
      totalAmount: true,
      vatScheme: true,
      depositApplied: true,
      costSnapshot: true,
      netProfit: true,
      marginBase: true,
      paidAmount: true,
      status: true,
      issueDate: true,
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
      customer: { select: { id: true, name: true, taxId: true, phone: true } },
      supplier: { select: { id: true, name: true } },
      salesRep: { select: { id: true, name: true } },
      payments: { orderBy: { paymentDate: 'desc' as const } },
    };

    if (page !== null) {
      const [total, invoices] = await Promise.all([
        prisma.invoice.count({ where }),
        prisma.invoice.findMany({
          where,
          select,
          orderBy: { issueDate: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      const items = invoices.map((inv) =>
        sanitizeInvoiceForRole(inv as unknown as Record<string, unknown>, scope.effectiveRole)
      );
      return NextResponse.json({
        items,
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    }

    const invoices = await prisma.invoice.findMany({
      where,
      select,
      orderBy: { issueDate: 'desc' },
      take: limit,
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
