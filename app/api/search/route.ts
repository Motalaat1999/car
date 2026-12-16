import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, resolveBranchScope, sanitizeVehicleForRole } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const q = (request.nextUrl.searchParams.get('q') || '').trim();
    if (!q) {
      return NextResponse.json({ vehicles: [], customers: [], invoices: [] });
    }

    const [rawVehicles, customers, invoices] = await Promise.all([
      prisma.vehicle.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          OR: [
            { vin: { contains: q, mode: 'insensitive' } },
            { plateNumber: { contains: q, mode: 'insensitive' } },
            { make: { contains: q, mode: 'insensitive' } },
            { model: { contains: q, mode: 'insensitive' } },
          ],
        },
        include: { branch: { select: { nameAr: true, code: true } } },
        take: 8,
      }),
      prisma.customer.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
            { taxId: { contains: q, mode: 'insensitive' } },
          ],
        },
        take: 8,
      }),
      prisma.invoice.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          OR: [
            { invoiceNumber: { contains: q, mode: 'insensitive' } },
            { customer: { name: { contains: q, mode: 'insensitive' } } },
          ],
        },
        include: {
          branch: { select: { nameAr: true } },
          customer: { select: { name: true } },
        },
        take: 8,
        orderBy: { issueDate: 'desc' },
      }),
    ]);

    const vehicles = rawVehicles.map((v) =>
      sanitizeVehicleForRole(v as unknown as Record<string, unknown>, scope.effectiveRole)
    );

    return NextResponse.json({ vehicles, customers, invoices });
  } catch (error) {
    return handleApiError(error);
  }
}
