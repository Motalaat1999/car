import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-slate-900 text-white border-slate-900',
        secondary: 'bg-slate-100 text-slate-700 border-slate-200',
        available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        reserved: 'bg-amber-50 text-amber-700 border-amber-200',
        in_transit: 'bg-sky-50 text-sky-700 border-sky-200',
        maintenance: 'bg-orange-50 text-orange-700 border-orange-200',
        sold: 'bg-slate-100 text-slate-600 border-slate-200',
        danger: 'bg-rose-50 text-rose-700 border-rose-200',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function VehicleStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
    AVAILABLE: { label: 'متاحة للبيع', variant: 'available' },
    RESERVED: { label: 'محجوزة بعربون', variant: 'reserved' },
    IN_TRANSIT: { label: 'في الطريق (ترانزيت)', variant: 'in_transit' },
    MAINTENANCE: { label: 'تحت الصيانة/التجهيز', variant: 'maintenance' },
    SOLD: { label: 'مباعة', variant: 'sold' },
  };
  const info = map[status] ?? { label: status, variant: 'secondary' };
  return <Badge variant={info.variant}>{info.label}</Badge>;
}

export function ZatcaStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
    CLEARED: { label: 'مفسوحة (Cleared)', variant: 'available' },
    REPORTED: { label: 'مُبلّغة (Reported)', variant: 'available' },
    QUEUED: { label: 'في طابور الإرسال', variant: 'in_transit' },
    PENDING: { label: 'بانتظار الإرسال', variant: 'reserved' },
    REJECTED: { label: 'مرفوضة', variant: 'danger' },
  };
  const info = map[status] ?? { label: status, variant: 'secondary' };
  return <Badge variant={info.variant}>{info.label}</Badge>;
}
