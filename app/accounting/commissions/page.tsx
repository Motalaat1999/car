'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatSAR } from '@/lib/utils';

export default function CommissionsPage() {
  const { activeBranchId, isSalesRep, buildUrl } = useErp();
  const [rows, setRows] = useState<
    Array<{
      id: number;
      saleAmount: string;
      commissionRate: string;
      commissionAmount: string;
      status: string;
      branch: { nameAr: string };
      salesRep: { name: string };
      invoice: { invoiceNumber: string };
      vehicle: { vin: string; make: string; model: string };
    }>
  >([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/commissions'), { cache: 'no-store' });
    if (res.ok) setRows(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  const payCommission = async (commissionId: number) => {
    const res = await fetch('/api/commissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commissionId, paymentMethod: 'BANK_TRANSFER' }),
    });
    const j = await res.json();
    if (!res.ok) {
      toast.error(j.error || 'فشل صرف العمولة');
      return;
    }
    toast.success('تم صرف العمولة وترحيل القيد المحاسبي');
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">عمولات مناديب المبيعات</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          تتبع العمولات المستحقة والمنصرفة لكل مندوب مبيعات حسب الفرع
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>سجل العمولات ({rows.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>المندوب</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>الفاتورة</TableHead>
                <TableHead>المركبة</TableHead>
                <TableHead>مبلغ البيع</TableHead>
                <TableHead>العمولة</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>إجراء</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-10 text-slate-400">
                    لا توجد عمولات مسجلة حالياً.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-semibold">{r.salesRep.name}</TableCell>
                    <TableCell>{r.branch.nameAr}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {r.invoice.invoiceNumber}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.vehicle.make} {r.vehicle.model} ({r.vehicle.vin})
                    </TableCell>
                    <TableCell className="tabular-nums">{formatSAR(r.saleAmount)}</TableCell>
                    <TableCell className="tabular-nums font-bold text-emerald-700">
                      {formatSAR(r.commissionAmount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === 'PAID' ? 'available' : 'reserved'}>
                        {r.status === 'PAID' ? 'مصروفة' : 'مستحقة'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {!isSalesRep && r.status !== 'PAID' && (
                        <Button size="sm" variant="outline" onClick={() => payCommission(r.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          صرف العمولة
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
