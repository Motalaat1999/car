import type { PrismaClient } from '@prisma/client';

export interface BrandSeedDef {
  slug: string;
  nameAr: string;
  nameEn: string;
  country: string;
  logoUrl: string;
  accentHex: string;
  sortOrder: number;
}

export const DEFAULT_CAR_BRANDS: BrandSeedDef[] = [
  { slug: 'toyota', nameAr: 'تويوتا', nameEn: 'Toyota', country: 'اليابان', logoUrl: '/brands/toyota.svg', accentHex: '#EB0A1E', sortOrder: 1 },
  { slug: 'lexus', nameAr: 'لكزس', nameEn: 'Lexus', country: 'اليابان', logoUrl: '/brands/lexus.svg', accentHex: '#1E293B', sortOrder: 2 },
  { slug: 'nissan', nameAr: 'نيسان', nameEn: 'Nissan', country: 'اليابان', logoUrl: '/brands/nissan.svg', accentHex: '#C3002F', sortOrder: 3 },
  { slug: 'hyundai', nameAr: 'هيونداي', nameEn: 'Hyundai', country: 'كوريا الجنوبية', logoUrl: '/brands/hyundai.svg', accentHex: '#002C5F', sortOrder: 4 },
  { slug: 'kia', nameAr: 'كيا', nameEn: 'Kia', country: 'كوريا الجنوبية', logoUrl: '/brands/kia.svg', accentHex: '#05141F', sortOrder: 5 },
  { slug: 'genesis', nameAr: 'جينيسيس', nameEn: 'Genesis', country: 'كوريا الجنوبية', logoUrl: '/brands/genesis.svg', accentHex: '#92704D', sortOrder: 6 },
  { slug: 'mercedes', nameAr: 'مرسيدس بنز', nameEn: 'Mercedes-Benz', country: 'ألمانيا', logoUrl: '/brands/mercedes.svg', accentHex: '#0F172A', sortOrder: 7 },
  { slug: 'bmw', nameAr: 'بي إم دبليو', nameEn: 'BMW', country: 'ألمانيا', logoUrl: '/brands/bmw.svg', accentHex: '#1C69D4', sortOrder: 8 },
  { slug: 'audi', nameAr: 'أودي', nameEn: 'Audi', country: 'ألمانيا', logoUrl: '/brands/audi.svg', accentHex: '#BB0A30', sortOrder: 9 },
  { slug: 'porsche', nameAr: 'بورش', nameEn: 'Porsche', country: 'ألمانيا', logoUrl: '/brands/porsche.svg', accentHex: '#B12B28', sortOrder: 10 },
  { slug: 'land-rover', nameAr: 'لاند روفر', nameEn: 'Land Rover', country: 'المملكة المتحدة', logoUrl: '/brands/land-rover.svg', accentHex: '#005A2B', sortOrder: 11 },
  { slug: 'ford', nameAr: 'فورد', nameEn: 'Ford', country: 'الولايات المتحدة', logoUrl: '/brands/ford.svg', accentHex: '#003478', sortOrder: 12 },
  { slug: 'chevrolet', nameAr: 'شيفروليه', nameEn: 'Chevrolet', country: 'الولايات المتحدة', logoUrl: '/brands/chevrolet.svg', accentHex: '#C89B3C', sortOrder: 13 },
  { slug: 'gmc', nameAr: 'جي إم سي', nameEn: 'GMC', country: 'الولايات المتحدة', logoUrl: '/brands/gmc.svg', accentHex: '#CC0000', sortOrder: 14 },
  { slug: 'cadillac', nameAr: 'كاديلاك', nameEn: 'Cadillac', country: 'الولايات المتحدة', logoUrl: '/brands/cadillac.svg', accentHex: '#1E293B', sortOrder: 15 },
  { slug: 'jeep', nameAr: 'جيب', nameEn: 'Jeep', country: 'الولايات المتحدة', logoUrl: '/brands/jeep.svg', accentHex: '#3A5311', sortOrder: 16 },
  { slug: 'honda', nameAr: 'هوندا', nameEn: 'Honda', country: 'اليابان', logoUrl: '/brands/honda.svg', accentHex: '#CC0000', sortOrder: 17 },
  { slug: 'mazda', nameAr: 'مازدا', nameEn: 'Mazda', country: 'اليابان', logoUrl: '/brands/mazda.svg', accentHex: '#101820', sortOrder: 18 },
  { slug: 'mitsubishi', nameAr: 'ميتسوبيشي', nameEn: 'Mitsubishi', country: 'اليابان', logoUrl: '/brands/mitsubishi.svg', accentHex: '#E60012', sortOrder: 19 },
  { slug: 'infiniti', nameAr: 'إنفينيتي', nameEn: 'Infiniti', country: 'اليابان', logoUrl: '/brands/infiniti.svg', accentHex: '#1E293B', sortOrder: 20 },
  { slug: 'tesla', nameAr: 'تسلا', nameEn: 'Tesla', country: 'الولايات المتحدة', logoUrl: '/brands/tesla.svg', accentHex: '#E31937', sortOrder: 21 },
  { slug: 'mg', nameAr: 'إم جي', nameEn: 'MG', country: 'المملكة المتحدة / الصين', logoUrl: '/brands/mg.svg', accentHex: '#C8102E', sortOrder: 22 },
  { slug: 'changan', nameAr: 'شانجان', nameEn: 'Changan', country: 'الصين', logoUrl: '/brands/changan.svg', accentHex: '#004A98', sortOrder: 23 },
  { slug: 'geely', nameAr: 'جيلي', nameEn: 'Geely', country: 'الصين', logoUrl: '/brands/geely.svg', accentHex: '#005BAC', sortOrder: 24 },
];

export async function ensureCarBrandsSeeded(prisma: PrismaClient): Promise<void> {
  const count = await prisma.carBrand.count();
  if (count > 0) return;

  for (const b of DEFAULT_CAR_BRANDS) {
    await prisma.carBrand.upsert({
      where: { slug: b.slug },
      update: {},
      create: b,
    });
  }

  // Auto-link any existing vehicles whose make matches a seeded brand
  const brands = await prisma.carBrand.findMany();
  const unlinked = await prisma.vehicle.findMany({
    where: { brandId: null },
    select: { id: true, make: true },
  });

  for (const v of unlinked) {
    const normalized = v.make.trim().toLowerCase();
    const match = brands.find(
      (b) =>
        b.nameAr.trim().toLowerCase() === normalized ||
        b.nameEn.trim().toLowerCase() === normalized ||
        b.slug === normalized ||
        normalized.includes(b.nameAr.trim().toLowerCase()) ||
        normalized.includes(b.nameEn.trim().toLowerCase())
    );
    if (match) {
      await prisma.vehicle.update({
        where: { id: v.id },
        data: { brandId: match.id },
      });
    }
  }
}

export async function matchBrandIdByMake(
  prisma: Pick<PrismaClient, 'carBrand'>,
  make: string
): Promise<number | null> {
  const normalized = make.trim().toLowerCase();
  if (!normalized) return null;
  const brands = await prisma.carBrand.findMany({ where: { isActive: true } });
  const match = brands.find(
    (b) =>
      b.nameAr.trim().toLowerCase() === normalized ||
      b.nameEn.trim().toLowerCase() === normalized ||
      b.slug === normalized ||
      normalized.includes(b.nameAr.trim().toLowerCase()) ||
      normalized.includes(b.nameEn.trim().toLowerCase())
  );
  return match?.id ?? null;
}
