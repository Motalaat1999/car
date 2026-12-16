import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { ensureCarBrandsSeeded } from '@/lib/brands';

export async function GET(request: NextRequest) {
  try {
    await resolveBranchScope(request);
    await ensureCarBrandsSeeded(prisma);

    const includeInactive = request.nextUrl.searchParams.get('includeInactive') === 'true';
    const brands = await prisma.carBrand.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
    });

    return NextResponse.json(brands);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const nameAr = String(body.nameAr || '').trim();
    const nameEn = String(body.nameEn || '').trim();
    if (!nameAr || !nameEn) {
      return NextResponse.json(
        { error: 'اسم الماركة بالعربية والإنجليزية مطلوبان.' },
        { status: 400 }
      );
    }

    const baseSlug = (body.slug ? String(body.slug) : nameEn)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = baseSlug || `brand-${Date.now()}`;

    const brand = await prisma.carBrand.create({
      data: {
        slug,
        nameAr,
        nameEn,
        country: body.country ? String(body.country).trim() : null,
        logoUrl: body.logoUrl ? String(body.logoUrl).trim() : '/brands/default.svg',
        accentHex: body.accentHex ? String(body.accentHex).trim() : '#0f172a',
        sortOrder: Number(body.sortOrder) || 100,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_CAR_BRAND',
      entity: 'CarBrand',
      entityId: brand.id,
      after: brand,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(brand, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
