import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Public Digital Showroom endpoint.
 * Strictly excludes sensitive internal fields: originalPurchasePrice, capitalizedExpenses, supplierId, notes.
 */
export async function GET(request: NextRequest) {
  try {
    const search = (request.nextUrl.searchParams.get('search') || '').trim();
    const condition = request.nextUrl.searchParams.get('condition');
    const branchIdRaw = request.nextUrl.searchParams.get('branchId');
    const branchId = branchIdRaw ? parseInt(branchIdRaw, 10) : null;

    const vehicles = await prisma.vehicle.findMany({
      where: {
        status: { in: ['AVAILABLE', 'RESERVED'] },
        ...(condition === 'NEW' || condition === 'USED' ? { condition } : {}),
        ...(branchId && !Number.isNaN(branchId) ? { branchId } : {}),
        ...(search
          ? {
              OR: [
                { make: { contains: search, mode: 'insensitive' } },
                { model: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        color: true,
        condition: true,
        mileage: true,
        suggestedSalePrice: true,
        status: true,
        branch: { select: { id: true, nameAr: true, city: true, phone: true } },
        brand: { select: { id: true, nameAr: true, nameEn: true, logoUrl: true } },
        media: {
          where: { mediaType: 'IMAGE' },
          select: { id: true, url: true, isPrimary: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 5,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(vehicles);
  } catch {
    return NextResponse.json({ error: 'تعذر تحميل المعرض الرقمي.' }, { status: 500 });
  }
}
