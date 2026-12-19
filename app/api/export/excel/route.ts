import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, requireRole, resolveBranchScope, sanitizeVehicleForRole } from '@/lib/auth';
import { buildRtlExcelBuffer, excelResponse } from '@/lib/export/excel';
import { maskSensitiveFields } from '@/lib/privacy';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const type = (request.nextUrl.searchParams.get('type') || 'vehicles').toLowerCase();

    if (type === 'vehicles') {
      const vehicles = await prisma.vehicle.findMany({
        where: { branchId: { in: scope.branchFilterIds } },
        include: { branch: { select: { nameAr: true } } },
        orderBy: { createdAt: 'desc' },
      });
      const rows = vehicles.map((v) => {
        const s = sanitizeVehicleForRole(v as unknown as Record<string, unknown>, scope.effectiveRole);
        return {
          vin: v.vin,
          make: v.make,
          model: v.model,
          year: v.year,
          condition: v.condition,
          status: v.status,
          branch: v.branch.nameAr,
          suggestedSalePrice: v.suggestedSalePrice ? Number(v.suggestedSalePrice) : 0,
          ...(scope.effectiveRole !== 'SALES_REP'
            ? {
                originalPurchasePrice: Number(s.originalPurchasePrice ?? 0),
                capitalizedExpenses: Number(s.capitalizedExpenses ?? 0),
              }
            : {}),
        };
      });

      const columns = [
        { header: 'رقم الهيكل VIN', key: 'vin', width: 22 },
        { header: 'الشركة', key: 'make', width: 14 },
        { header: 'الموديل', key: 'model', width: 14 },
        { header: 'السنة', key: 'year', width: 10 },
        { header: 'النوع', key: 'condition', width: 12 },
        { header: 'الحالة', key: 'status', width: 14 },
        { header: 'الفرع', key: 'branch', width: 20 },
        { header: 'السعر المقترح', key: 'suggestedSalePrice', width: 16, numFmt: '#,##0.00' },
        ...(scope.effectiveRole !== 'SALES_REP'
          ? [
              { header: 'سعر الشراء', key: 'originalPurchasePrice', width: 16, numFmt: '#,##0.00' },
              { header: 'مصروفات مرسملة', key: 'capitalizedExpenses', width: 16, numFmt: '#,##0.00' },
            ]
          : []),
      ];

      const buf = await buildRtlExcelBuffer({
        sheetName: 'السيارات',
        title: 'تقرير مخزون السيارات — AutoERP',
        columns,
        rows,
      });
      return excelResponse(buf, `vehicles-${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    if (type === 'invoices') {
      requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
      const invoices = await prisma.invoice.findMany({
        where: { branchId: { in: scope.branchFilterIds } },
        include: {
          branch: { select: { nameAr: true } },
          customer: { select: { name: true, phone: true } },
        },
        orderBy: { issueDate: 'desc' },
      });
      const rows = invoices.map((inv) => {
        const cust = inv.customer ? maskSensitiveFields(inv.customer, scope.isSuperAdmin) : null;
        return {
          invoiceNumber: inv.invoiceNumber,
          invoiceType: inv.invoiceType,
          branch: inv.branch.nameAr,
          customer: cust?.name ?? '—',
          phone: cust?.phone ?? '—',
          subtotal: Number(inv.subtotal),
          vatAmount: Number(inv.vatAmount),
          totalAmount: Number(inv.totalAmount),
          zatcaStatus: inv.zatcaStatus,
          issueDate: inv.issueDate.toISOString().slice(0, 10),
        };
      });

      const buf = await buildRtlExcelBuffer({
        sheetName: 'الفواتير',
        title: 'تقرير الفواتير — AutoERP',
        columns: [
          { header: 'رقم الفاتورة', key: 'invoiceNumber', width: 20 },
          { header: 'النوع', key: 'invoiceType', width: 15 },
          { header: 'الفرع', key: 'branch', width: 18 },
          { header: 'العميل', key: 'customer', width: 22 },
          { header: 'الجوال', key: 'phone', width: 16 },
          { header: 'المبلغ قبل الضريبة', key: 'subtotal', width: 16, numFmt: '#,##0.00' },
          { header: 'الضريبة', key: 'vatAmount', width: 14, numFmt: '#,##0.00' },
          { header: 'الإجمالي', key: 'totalAmount', width: 16, numFmt: '#,##0.00' },
          { header: 'ZATCA', key: 'zatcaStatus', width: 14 },
          { header: 'التاريخ', key: 'issueDate', width: 14 },
        ],
        rows,
      });
      return excelResponse(buf, `invoices-${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    if (type === 'journal') {
      requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
      const entries = await prisma.journalEntry.findMany({
        where: { branchId: { in: scope.branchFilterIds } },
        include: { branch: { select: { nameAr: true } } },
        orderBy: { entryDate: 'desc' },
        take: 500,
      });
      const buf = await buildRtlExcelBuffer({
        sheetName: 'القيود اليومية',
        title: 'دفتر اليومية — AutoERP',
        columns: [
          { header: 'رقم القيد', key: 'entryNumber', width: 20 },
          { header: 'التاريخ', key: 'entryDate', width: 14 },
          { header: 'الفرع', key: 'branch', width: 18 },
          { header: 'المصدر', key: 'sourceType', width: 14 },
          { header: 'البيان', key: 'description', width: 32 },
          { header: 'المدين', key: 'totalDebit', width: 16, numFmt: '#,##0.00' },
          { header: 'الدائن', key: 'totalCredit', width: 16, numFmt: '#,##0.00' },
          { header: 'الحالة', key: 'status', width: 12 },
        ],
        rows: entries.map((e) => ({
          entryNumber: e.entryNumber,
          entryDate: e.entryDate.toISOString().slice(0, 10),
          branch: e.branch.nameAr,
          sourceType: e.sourceType,
          description: e.description ?? '',
          totalDebit: Number(e.totalDebit),
          totalCredit: Number(e.totalCredit),
          status: e.status,
        })),
      });
      return excelResponse(buf, `journal-${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    return new Response(JSON.stringify({ error: 'نوع التصدير غير مدعوم.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
