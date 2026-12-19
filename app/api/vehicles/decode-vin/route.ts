import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, resolveBranchScope } from '@/lib/auth';
import { vinSchema } from '@/lib/validation/vehicles';

const globalVinCache = globalThis as unknown as {
  vinDecodeCache?: Map<string, { data: Record<string, string>; expiresAt: number }>;
};

function getCache() {
  if (!globalVinCache.vinDecodeCache) globalVinCache.vinDecodeCache = new Map();
  return globalVinCache.vinDecodeCache;
}

export async function GET(request: NextRequest) {
  try {
    await resolveBranchScope(request);
    const vin = vinSchema.parse(request.nextUrl.searchParams.get('vin') ?? '');

    const cache = getCache();
    const cached = cache.get(vin);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({ vin, cached: true, ...cached.data });
    }

    const res = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) {
      return NextResponse.json({ error: 'تعذر الاتصال بخدمة فك تشفير VIN.' }, { status: 502 });
    }
    const json = (await res.json()) as { Results?: Array<Record<string, string>> };
    const first = json.Results?.[0] ?? {};
    const data = {
      make: first.Make || '',
      model: first.Model || '',
      year: first.ModelYear || '',
      bodyClass: first.BodyClass || '',
      fuelType: first.FuelTypePrimary || '',
      engineCylinders: first.EngineCylinders || '',
      plantCountry: first.PlantCountry || '',
    };

    cache.set(vin, { data, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    return NextResponse.json({ vin, cached: false, ...data });
  } catch (error) {
    return handleApiError(error);
  }
}
