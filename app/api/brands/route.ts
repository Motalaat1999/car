import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { ensureCarBrandsSeeded } from '@/lib/brands';

const createBrandSchema = z.object({
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  slug: z.string().trim().max(120).optional(),
  country: z.string().trim().max(80).optional().nullable(),
  logoUrl: z.string().trim().max(400).optional().nullable(),
  accentHex: z.string().trim().max(20).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).optional().default(100),
});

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
    const body = createBrandSchema.parse(await request.json());
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const nameAr = body.nameAr;
    const nameEn = body.nameEn;

    const baseSlug = (body.slug || nameEn)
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
        country: body.country || null,
        logoUrl: body.logoUrl || '/brands/default.svg',
        accentHex: body.accentHex || '#0f172a',
        sortOrder: body.sortOrder,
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
