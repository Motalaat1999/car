'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, VehicleStatusBadge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatSAR } from '@/lib/utils';

export default function SpecializedReportsPage() {
  const { activeBranchId, isSalesRep, buildUrl } = useErp();
  const [data, setData] = useState<{
    inventoryAging: Array<{
      id: number;
      vin: string;
      make: string;
      model: string;
      year: number;
      branchNameAr: string;
      status: string;
      daysInStock: number;
      isStagnant: boolean;
      bookCost?: string;
    }>;
    vinProfitability: Array<{
      invoiceNumber: string;
      branchNameAr: string;
      vin: string;
      vehicleName: string;
      originalPurchasePrice: string;
      capitalizedExpenses: string;
      saleRevenue: string;
      netProfit: string;
      marginPercent: string;
    }>;
    arAging: Array<{
      invoiceNumber: string;
      branchNameAr: string;
      customerName: string;
      remainingAmount: string;
      ageDays: number;
      bucket: string;
    }>;
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/reports', { scope: 'specialized' }), {
      cache: 'no-store',
    });
    if (res.ok) setData(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  if (!data) return null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">التقارير التخصصية</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          تحليل ربحية كل سيارة (VIN)، أعمار المخزون، وأعمار الذمم المالية
        </p>
      </div>

      <Tabs defaultValue={isSalesRep ? 'aging' : 'vin'}>
        <TabsList>
          {!isSalesRep && <TabsTrigger value="vin">ربحية كل سيارة (VIN)</TabsTrigger>}
          <TabsTrigger value="aging">أعمار المخزون ({data.inventoryAging.length})</TabsTrigger>
          <TabsTrigger value="ar">أعمار الذمم ({data.arAging.length})</TabsTrigger>
        </TabsList>

        {!isSalesRep && (
          <TabsContent value="vin">
            <Card>
              <CardHeader>
                <CardTitle>تقرير ربحية كل VIN</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>الفاتورة</TableHead>
                      <TableHead>الفرع</TableHead>
                      <TableHead>VIN / السيارة</TableHead>
                      <TableHead>سعر الشراء</TableHead>
                      <TableHead>مصاريف مرسملة</TableHead>
                      <TableHead>سعر البيع</TableHead>
                      <TableHead>صافي الربح</TableHead>
                      <TableHead>الهامش %</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.vinProfitability.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {r.invoiceNumber}
                        </TableCell>
                        <TableCell>{r.branchNameAr}</TableCell>
                        <TableCell>
                          <div className="font-medium">{r.vehicleName}</div>
                          <div className="font-mono text-xs text-slate-400">{r.vin}</div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatSAR(r.originalPurchasePrice)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatSAR(r.capitalizedExpenses)}
                        </TableCell>
                        <TableCell className="tabular-nums">{formatSAR(r.saleRevenue)}</TableCell>
                        <TableCell className="tabular-nums font-bold text-emerald-700">
                          {formatSAR(r.netProfit)}
                        </TableCell>
                        <TableCell className="tabular-nums">{r.marginPercent}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="aging">
          <Card>
            <CardHeader>
              <CardTitle>تقرير أعمار المخزون</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>المركبة / VIN</TableHead>
                    <TableHead>الفرع</TableHead>
                    <TableHead>الحالة</TableHead>
                    <TableHead>العمر بالأيام</TableHead>
                    {!isSalesRep && <TableHead>التكلفة الدفترية</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.inventoryAging.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell>
                        <div className="font-medium">
                          {v.make} {v.model} ({v.year})
                        </div>
                        <div className="font-mono text-xs text-slate-400">{v.vin}</div>
                      </TableCell>
                      <TableCell>{v.branchNameAr}</TableCell>
                      <TableCell>
                        <VehicleStatusBadge status={v.status} />
                      </TableCell>
                      <TableCell>
                        <Badge variant={v.isStagnant ? 'danger' : 'secondary'} className="tabular-nums">
                          {v.daysInStock} يوم
                        </Badge>
                      </TableCell>
                      {!isSalesRep && (
                        <TableCell className="tabular-nums">{formatSAR(v.bookCost)}</TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ar">
          <Card>
            <CardHeader>
              <CardTitle>تقرير أعمار الذمم المدينة والتمويل</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>الفاتورة</TableHead>
                    <TableHead>الفرع</TableHead>
                    <TableHead>العميل / البنك</TableHead>
                    <TableHead>المتبقي</TableHead>
                    <TableHead>الشريحة العمرية</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.arAging.map((a, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {a.invoiceNumber}
                      </TableCell>
                      <TableCell>{a.branchNameAr}</TableCell>
                      <TableCell>{a.customerName}</TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {formatSAR(a.remainingAmount)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="reserved" className="tabular-nums">
                          {a.bucket} يوم ({a.ageDays})
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
