'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function WindowQrSticker({
  vehicleId,
  make,
  model,
  year,
  priceText,
}: {
  vehicleId: number;
  make: string;
  model: string;
  year: number;
  priceText?: string;
}) {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    const targetUrl = `${window.location.origin}/showroom/${vehicleId}`;
    QRCode.toDataURL(targetUrl, { width: 220, margin: 1 }).then(setQrUrl).catch(() => {});
  }, [vehicleId]);

  return (
    <div dir="rtl" className="w-[320px] rounded-2xl border-2 border-slate-900 bg-white p-5 text-center space-y-3 shadow-sm">
      <div className="text-xs font-semibold tracking-wider text-slate-500">AutoERP — المعرض الرقمي</div>
      <div className="text-lg font-bold text-slate-900">
        {make} {model} {year}
      </div>
      {priceText ? <div className="text-xl font-extrabold text-emerald-700 font-mono">{priceText}</div> : null}
      {qrUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qrUrl} alt="Vehicle QR" className="mx-auto h-40 w-40 rounded border p-1" />
      ) : null}
      <p className="text-xs text-slate-600">امسح الرمز لمشاهدة الصور والمواصفات</p>
      <div className="print:hidden">
        <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
          <Printer className="h-4 w-4 ml-1" />
          طباعة ملصق الزجاج
        </Button>
      </div>
    </div>
  );
}
