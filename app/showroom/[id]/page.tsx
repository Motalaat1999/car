'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Car } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { WindowQrSticker } from '@/components/vehicles/WindowQrSticker';
import { formatSAR } from '@/lib/utils';

interface PublicVehicleDetail {
  id: number;
  make: string;
  model: string;
  year: number;
  color: string;
  condition: string;
  mileage: number;
  suggestedSalePrice: string | null;
  branch: { nameAr: string; city: string; address: string | null; phone: string | null };
  media: Array<{ id: number; url: string }>;
}

export default function ShowroomDetailPage() {
  const params = useParams<{ id: string }>();
  const [vehicle, setVehicle] = useState<PublicVehicleDetail | null>(null);

  useEffect(() => {
    fetch(`/api/public/showroom/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setVehicle)
      .catch(() => {});
  }, [params.id]);

  if (!vehicle) {
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
        جاري التحميل...
      </div>
    );
  }

  const priceText = vehicle.suggestedSalePrice ? formatSAR(vehicle.suggestedSalePrice) : undefined;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <Link href="/showroom" className="inline-flex items-center text-sm text-slate-600 hover:text-slate-900">
          <ArrowRight className="h-4 w-4 ml-1" />
          العودة للمعرض الرقمي
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 bg-white overflow-hidden">
            <div className="h-72 bg-slate-200 flex items-center justify-center">
              {vehicle.media[0]?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vehicle.media[0].url} alt={`${vehicle.make} ${vehicle.model}`} className="w-full h-full object-cover" />
              ) : (
                <Car className="h-16 w-16 text-slate-400" />
              )}
            </div>
            <CardContent className="p-6 space-y-3">
              <h1 className="text-2xl font-extrabold">{vehicle.make} {vehicle.model} {vehicle.year}</h1>
              {priceText ? <div className="text-2xl font-extrabold text-emerald-700 font-mono">{priceText}</div> : null}
              <div className="grid grid-cols-2 gap-3 text-sm pt-2 border-t">
                <div><span className="text-slate-500">الحالة:</span> {vehicle.condition === 'NEW' ? 'جديدة' : 'مستعملة'}</div>
                <div><span className="text-slate-500">اللون:</span> {vehicle.color}</div>
                <div><span className="text-slate-500">الممشى:</span> {vehicle.mileage.toLocaleString()} كم</div>
                <div><span className="text-slate-500">الفرع:</span> {vehicle.branch.nameAr}</div>
              </div>
              {vehicle.branch.phone ? (
                <div className="pt-2 text-sm text-slate-700">للاستفسار: <span className="font-mono">{vehicle.branch.phone}</span></div>
              ) : null}
            </CardContent>
          </Card>

          <div className="flex justify-center">
            <WindowQrSticker
              vehicleId={vehicle.id}
              make={vehicle.make}
              model={vehicle.model}
              year={vehicle.year}
              priceText={priceText}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
