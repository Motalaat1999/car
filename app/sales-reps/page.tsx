'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface RepProfile {
  id: number;
  commissionMode: string;
  baseCommissionValue: string;
  maxDiscountPercent: string;
  isActive: boolean;
  user: { id: number; name: string; email: string };
  branch: { nameAr: string };
  targets: Array<{ year: number; month: number; targetCars: number; targetRevenue: string }>;
}

export default function SalesRepsPage() {
  const { buildUrl } = useErp();
  const [reps, setReps] = useState<RepProfile[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/sales-reps'));
    if (res.ok) setReps(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Award className="h-6 w-6 text-amber-500" />
          إدارة مناديب المبيعات والأهداف
        </h1>
        <p className="text-sm text-slate-500">شرائح العمولات وحدود الخصم والأهداف الشهرية</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reps.map((r) => (
          <Card key={r.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{r.user.name}</CardTitle>
                <Badge variant={r.isActive ? 'default' : 'secondary'}>
                  {r.isActive ? 'نشط' : 'موقوف'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">{r.branch.nameAr} — {r.user.email}</p>
            </CardHeader>
            <CardContent className="text-sm space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">نظام العمولة</span>
                <span className="font-mono">{r.commissionMode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">القيمة الأساسية</span>
                <span className="font-mono">{r.baseCommissionValue}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">أقصى خصم</span>
                <span className="font-mono">{r.maxDiscountPercent}%</span>
              </div>
              {r.targets[0] ? (
                <div className="mt-2 pt-2 border-t text-xs text-slate-600 flex justify-between">
                  <span>هدف {r.targets[0].year}/{r.targets[0].month}</span>
                  <span className="font-mono">{r.targets[0].targetCars} سيارة / {formatSAR(r.targets[0].targetRevenue)}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
        {reps.length === 0 ? (
          <Card className="md:col-span-3">
            <CardContent className="py-10 text-center text-slate-500 text-sm">
              لا توجد ملفات مناديب مضافة بعد. يمكنك إنشاؤها عبر <code>POST /api/sales-reps</code>.
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
