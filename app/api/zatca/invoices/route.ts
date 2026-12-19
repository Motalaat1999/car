import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ZatcaStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  assertBranchAccess,
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
} from '@/lib/auth';
import { signBranchInvoice, submitBranchInvoiceToZatca } from '@/lib/zatca/ZatcaBranchService';
import { roundMoney } from '@/lib/money';

const zatcaSubmitSchema = z.object({
  invoiceId: z.coerce.number().int().positive(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const status = request.nextUrl.searchParams.get('status');
    const subType = request.nextUrl.searchParams.get('subType');
    const search = (request.nextUrl.searchParams.get('search') || '').trim();

    const invoices = await prisma.invoice.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'] },
        ...(status && status !== 'ALL' ? { zatcaStatus: status as ZatcaStatus } : {}),
        ...(subType && subType !== 'ALL' ? { zatcaSubType: subType } : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search, mode: 'insensitive' } },
                { zatcaUUID: { contains: search, mode: 'insensitive' } },
                { customer: { name: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        customer: { select: { id: true, name: true, taxId: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true } },
      },
      orderBy: { issueDate: 'desc' },
      take: 100,
    });

    const stats = {
      total: invoices.length,
      clearedOrReported: invoices.filter((i) => ['CLEARED', 'REPORTED'].includes(i.zatcaStatus)).length,
      pendingOrQueued: invoices.filter((i) => ['PENDING', 'QUEUED'].includes(i.zatcaStatus)).length,
      rejected: invoices.filter((i) => i.zatcaStatus === 'REJECTED').length,
    };

    const items = invoices.map((inv) => ({
      id: inv.id,
      branchId: inv.branchId,
      branchNameAr: inv.branch.nameAr,
      branchCode: inv.branch.code,
      invoiceNumber: inv.invoiceNumber,
      invoiceType: inv.invoiceType,
      zatcaSubType: inv.zatcaSubType,
      zatcaStatus: inv.zatcaStatus,
      zatcaUUID: inv.zatcaUUID,
      zatcaICV: inv.zatcaICV,
      zatcaPIH: inv.zatcaPIH,
      zatcaHash: inv.zatcaHash,
      zatcaQR: inv.zatcaQR,
      zatcaXML: inv.zatcaXML,
      zatcaClearedAt: inv.zatcaClearedAt,
      zatcaErrors: inv.zatcaErrors,
      subtotal: roundMoney(inv.subtotal).toFixed(2),
      vatAmount: roundMoney(inv.vatAmount).toFixed(2),
      totalAmount: roundMoney(inv.totalAmount).toFixed(2),
      issueDate: inv.issueDate,
      customerName: inv.customer?.name || 'عميل نقدي',
      vin: inv.vehicle?.vin || null,
    }));

    return NextResponse.json({ stats, invoices: items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const body = zatcaSubmitSchema.parse(await request.json());
    const invoiceId = body.invoiceId;

    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) {
      return NextResponse.json({ error: 'الفاتورة غير موجودة.' }, { status: 404 });
    }
    assertBranchAccess(scope, invoice.branchId);

    await signBranchInvoice(invoiceId);
    const res = await submitBranchInvoiceToZatca(invoiceId);
    await logAudit(prisma, {
      userId: scope.userId,
      branchId: invoice.branchId,
      action: 'SUBMIT_ZATCA_INVOICE',
      entity: 'Invoice',
      entityId: invoiceId,
      after: { status: res.status, success: res.success },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (error) {
    return handleApiError(error);
  }
}
