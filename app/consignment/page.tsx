'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { VehicleStatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatSAR } from '@/lib/utils';
import { BrandSelect } from '@/components/shared/BrandSelect';

export default function ConsignmentPage() {
  const { auth, activeBranchId, isSalesRep, buildUrl } = useErp();
  const [vehicles, setVehicles] = useState<
    Array<{
      id: number;
      vin: string;
      make: string;
      model: string;
      year: number;
      status: string;
      consignmentFeeType: string | null;
      consignmentFeeValue: string | null;
      suggestedSalePrice: string | null;
      branch: { nameAr: string };
      consignor?: { name: string } | null;
    }>
  >([]);
  const [customers, setCustomers] = useState<Array<{ id: number; name: string }>>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    branchId: '',
    brandId: '',
    vin: '',
    make: '',
    model: '',
    year: String(new Date().getFullYear()),
    condition: 'USED',
    consignorId: '',
    consignmentFeeType: 'FIXED',
    consignmentFeeValue: '3000',
    suggestedSalePrice: '',
  });

  const load = useCallback(async () => {
    const [vRes, cRes] = await Promise.all([
      fetch(buildUrl('/api/vehicles', { ownershipType: 'CONSIGNMENT' }), { cache: 'no-store' }),
      fetch('/api/customers', { cache: 'no-store' }),
    ]);
    if (vRes.ok) setVehicles(await vRes.json());
    if (cRes.ok) setCustomers(await cRes.json());
  }, [buildUrl]);

  const effectiveBranchId =
    form.branchId ||
    (activeBranchId && activeBranchId !== 'ALL'
      ? activeBranchId
      : String(auth?.branches[0]?.branchId ?? ''));

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.make.trim()) {
      toast.error('يرجى اختيار الماركة أو إدخال اسم الشركة المصنعة');
      return;
    }
    const res = await fetch('/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        branchId: parseInt(effectiveBranchId, 10),
        brandId: form.brandId ? parseInt(form.brandId, 10) : null,
        ownershipType: 'CONSIGNMENT',
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل تسجيل سيارة الأمانة');
      return;
    }
    toast.success('تم استلام سيارة الأمانة وإدراجها في العرض');
    setOpen(false);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">سيارات الأمانة (البيع بالعمولة)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            سيارات مملوكة للغير تُعرض للبيع في المعرض مقابل عمولة ثابتة أو نسبة مئوية
          </p>
        </div>
        {!isSalesRep && (
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            إدخال سيارة أمانة
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>قائمة سيارات الأمانة ({vehicles.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>VIN</TableHead>
                <TableHead>المركبة</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>المالك (المُودِع)</TableHead>
                <TableHead>العمولة المتفق عليها</TableHead>
                <TableHead>السعر المقترح</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vehicles.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-slate-400">
                    لا توجد سيارات أمانة مسجلة حالياً.
                  </TableCell>
                </TableRow>
              ) : (
                vehicles.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono text-xs tabular-nums">
                      <Link href={buildUrl(`/vehicles/${v.id}`)} className="hover:underline">
                        {v.vin}
                      </Link>
                    </TableCell>
                    <TableCell className="font-medium">
                      {v.make} {v.model} ({v.year})
                    </TableCell>
                    <TableCell>{v.branch.nameAr}</TableCell>
                    <TableCell>{v.consignor?.name || '—'}</TableCell>
                    <TableCell className="tabular-nums">
                      {v.consignmentFeeType === 'PERCENTAGE'
                        ? `${v.consignmentFeeValue}%`
                        : formatSAR(v.consignmentFeeValue)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatSAR(v.suggestedSalePrice)}
                    </TableCell>
                    <TableCell>
                      <VehicleStatusBadge status={v.status} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تسجيل سيارة أمانة جديدة</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>الفرع *</Label>
                <Select
                  value={effectiveBranchId}
                  onValueChange={(v) => setForm((f) => ({ ...f, branchId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {auth?.branches.map((b) => (
                      <SelectItem key={b.branchId} value={String(b.branchId)}>
                        {b.branchNameAr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>VIN *</Label>
                <Input
                  required
                  dir="ltr"
                  value={form.vin}
                  onChange={(e) => setForm((f) => ({ ...f, vin: e.target.value }))}
                />
              </div>
              <div className="col-span-2">
                <BrandSelect
                  brandId={form.brandId}
                  make={form.make}
                  onChange={({ brandId, make }) => setForm((f) => ({ ...f, brandId, make }))}
                />
              </div>
              <div className="space-y-1">
                <Label>الموديل *</Label>
                <Input
                  required
                  value={form.model}
                  onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>مالك السيارة (من الأطراف)</Label>
                <Select
                  value={form.consignorId}
                  onValueChange={(v) => setForm((f) => ({ ...f, consignorId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="اختر المالك" />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>قيمة العمولة (ر.س أو %)</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={form.consignmentFeeValue}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, consignmentFeeValue: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>السعر المطلوب للبيع</Label>
              <Input
                type="number"
                className="tabular-nums"
                value={form.suggestedSalePrice}
                onChange={(e) =>
                  setForm((f) => ({ ...f, suggestedSalePrice: e.target.value }))
                }
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit">حفظ</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
