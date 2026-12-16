'use client';

import React from 'react';
import Image from 'next/image';
import { Car } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CarBrandInfo {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  country?: string | null;
  logoUrl: string;
  accentHex?: string | null;
}

const SIZE_MAP = {
  xs: { box: 'h-6 w-6 rounded-md', px: 24, icon: 'h-3.5 w-3.5', text: 'text-[9px]' },
  sm: { box: 'h-9 w-9 rounded-xl', px: 36, icon: 'h-4 w-4', text: 'text-[11px]' },
  md: { box: 'h-11 w-11 rounded-xl', px: 44, icon: 'h-5 w-5', text: 'text-xs' },
  lg: { box: 'h-14 w-14 rounded-2xl', px: 56, icon: 'h-6 w-6', text: 'text-sm' },
  xl: { box: 'h-20 w-20 rounded-2xl', px: 80, icon: 'h-8 w-8', text: 'text-base' },
} as const;

export function BrandLogo({
  brand,
  make,
  size = 'md',
  className,
}: {
  brand?: Partial<CarBrandInfo> | null;
  make?: string;
  size?: keyof typeof SIZE_MAP;
  className?: string;
}) {
  const cfg = SIZE_MAP[size];
  const label = brand?.nameAr || make || 'سيارة';

  if (brand?.logoUrl) {
    return (
      <span
        className={cn(
          'relative inline-flex shrink-0 overflow-hidden bg-slate-950 ring-1 ring-slate-200/80 shadow-sm',
          cfg.box,
          className
        )}
        style={
          brand.accentHex && (size === 'lg' || size === 'xl')
            ? {
                boxShadow: `0 10px 26px -10px ${brand.accentHex}70, 0 0 0 1px ${brand.accentHex}33`,
              }
            : undefined
        }
        title={brand.nameEn ? `${label} (${brand.nameEn})` : label}
      >
        <Image
          src={brand.logoUrl}
          alt={label}
          width={cfg.px}
          height={cfg.px}
          unoptimized
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        'relative shrink-0 inline-flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-white ring-1 ring-slate-200 shadow-sm font-bold',
        cfg.box,
        className
      )}
      title={label}
    >
      {make ? (
        <span className={cfg.text}>{make.trim().slice(0, 2)}</span>
      ) : (
        <Car className={cfg.icon} />
      )}
    </span>
  );
}
