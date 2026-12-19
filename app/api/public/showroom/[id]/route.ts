import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Public Digital Showroom single vehicle detail endpoint.
 * Strictly excludes originalPurchasePrice, capitalizedExpenses, supplierId, notes.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    if (Number.isNaN(vehicleId)) {
      return NextResponse.json({ error: 'معرف السيارة غير صالح.' }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, status: { in: ['AVAILABLE', 'RESERVED'] } },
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
        branch: { select: { id: true, nameAr: true, city: true, address: true, phone: true } },
        brand: { select: { id: true, nameAr: true, nameEn: true, logoUrl: true } },
        media: {
          select: { id: true, url: true, mediaType: true, isPrimary: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير متاحة.' }, { status: 404 });
    }
    return NextResponse.json(vehicle);
  } catch {
    return NextResponse.json({ error: 'تعذر تحميل بيانات السيارة.' }, { status: 500 });
  }
}
