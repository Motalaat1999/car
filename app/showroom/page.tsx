'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Car, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface PublicVehicle {
  id: number;
  make: string;
  model: string;
  year: number;
  color: string;
  condition: string;
  mileage: number;
  suggestedSalePrice: string | null;
  status: string;
  branch: { nameAr: string; city: string };
  media: Array<{ url: string }>;
}

export default function ShowroomPage() {
  const [vehicles, setVehicles] = useState<PublicVehicle[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const url = search ? `/api/public/showroom?search=${encodeURIComponent(search)}` : '/api/public/showroom';
    fetch(url).then((r) => r.ok ? r.json() : []).then(setVehicles).catch(() => {});
  }, [search]);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 p-6 space-y-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 flex items-center gap-2">
              <Car className="h-8 w-8 text-emerald-600" />
              المعرض الرقمي
            </h1>
            <p className="text-sm text-slate-600">تصفح السيارات المتاحة في جميع الفروع</p>
          </div>
          <div className="relative w-full md:w-80">
            <Search className="h-4 w-4 absolute right-3 top-3 text-slate-400" />
            <Input
              className="pr-9 bg-white"
              placeholder="ابحث بالماركة أو الموديل..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {vehicles.map((v) => (
            <Link key={v.id} href={`/showroom/${v.id}`}>
              <Card className="hover:shadow-md transition-shadow overflow-hidden bg-white">
                <div className="h-44 bg-slate-200 flex items-center justify-center">
                  {v.media[0]?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={v.media[0].url} alt={`${v.make} ${v.model}`} className="w-full h-full object-cover" />
                  ) : (
                    <Car className="h-12 w-12 text-slate-400" />
                  )}
                </div>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-slate-900">{v.make} {v.model} {v.year}</h2>
                    <Badge variant="secondary">{v.condition === 'NEW' ? 'جديدة' : 'مستعملة'}</Badge>
                  </div>
                  <div className="text-xs text-slate-500">{v.branch.nameAr} — {v.color} — {v.mileage.toLocaleString()} كم</div>
                  {v.suggestedSalePrice ? (
                    <div className="text-lg font-extrabold text-emerald-700 font-mono">{formatSAR(v.suggestedSalePrice)}</div>
                  ) : null}
                </CardContent>
              </Card>
            </Link>
          ))}
          {vehicles.length === 0 ? (
            <div className="col-span-full py-16 text-center text-slate-500">لا توجد سيارات معروضة حالياً.</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
