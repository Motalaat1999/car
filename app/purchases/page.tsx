'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PackagePlus } from 'lucide-react';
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
import { formatDateAr, formatSAR } from '@/lib/utils';

export default function PurchasesPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [invoices, setInvoices] = useState<
    Array<{
      id: number;
      invoiceNumber: string;
      subtotal: string;
      vatAmount: string;
      totalAmount: string;
      status: string;
      issueDate: string;
      branch: { nameAr: string };
      supplier?: { name: string } | null;
      vehicle?: { id: number; vin: string; make: string; model: string } | null;
    }>
  >([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/invoices', { invoiceType: 'PURCHASE' }), {
      cache: 'no-store',
    });
    if (res.ok) setInvoices(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">فواتير المشتريات</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            سجل مشتريات المركبات المملوكة والضريبة المدخلة لكل فرع
          </p>
        </div>
        <Button asChild>
          <Link href={buildUrl('/vehicles')}>
            <PackagePlus className="h-4 w-4" />
            إدخال شراء سيارة جديدة
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>سجل فواتير الشراء ({invoices.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم الفاتورة</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>المورد</TableHead>
                <TableHead>المركبة / VIN</TableHead>
                <TableHead>الصافي</TableHead>
                <TableHead>الضريبة</TableHead>
                <TableHead>الإجمالي</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-10 text-slate-400">
                    لا توجد فواتير شراء مسجلة في النطاق المحدد.
                  </TableCell>
                </TableRow>
              ) : (
                invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs font-semibold tabular-nums">
                      {inv.invoiceNumber}
                    </TableCell>
                    <TableCell>{inv.branch.nameAr}</TableCell>
                    <TableCell>{inv.supplier?.name || 'مورد نقدي'}</TableCell>
                    <TableCell className="text-xs">
                      {inv.vehicle ? (
                        <Link
                          href={buildUrl(`/vehicles/${inv.vehicle.id}`)}
                          className="hover:underline"
                        >
                          {inv.vehicle.make} {inv.vehicle.model} ({inv.vehicle.vin})
                        </Link>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{formatSAR(inv.subtotal)}</TableCell>
                    <TableCell className="tabular-nums">{formatSAR(inv.vatAmount)}</TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatSAR(inv.totalAmount)}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDateAr(inv.issueDate)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={inv.status === 'PAID' ? 'available' : 'reserved'}>
                        {inv.status === 'PAID' ? 'مسددة' : 'مستحقة'}
                      </Badge>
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
