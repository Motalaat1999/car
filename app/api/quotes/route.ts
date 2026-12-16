import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { roundMoney, toDec, toPrismaDecimal } from '@/lib/money';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const quotes = await prisma.quote.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { nameAr: true, code: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true, status: true } },
        customer: { select: { id: true, name: true, phone: true } },
        salesRep: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(quotes);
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
    const price = roundMoney(body.quotedPrice);
    const vatRate = toDec(body.vatRate ?? '0.15');
    const vatAmount = roundMoney(price.times(vatRate));
    const totalAmount = roundMoney(price.plus(vatAmount));

    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    const count = await prisma.quote.count();
    const quoteNumber = `QT-${branch?.code || 'BR'}-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const quote = await prisma.quote.create({
      data: {
        branchId,
        quoteNumber,
        vehicleId: parseInt(body.vehicleId, 10),
        customerId: body.customerId ? parseInt(body.customerId, 10) : null,
        customerName: body.customerName || 'عميل محتمل',
        customerPhone: body.customerPhone || null,
        quotedPrice: toPrismaDecimal(price),
        vatAmount: toPrismaDecimal(vatAmount),
        totalAmount: toPrismaDecimal(totalAmount),
        validUntil: body.validUntil
          ? new Date(body.validUntil)
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        status: 'SENT',
        notes: body.notes || null,
        salesRepId: scope.userId,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_QUOTE',
      entity: 'Quote',
      entityId: quote.id,
      after: quote,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(quote, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
