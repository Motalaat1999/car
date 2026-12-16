'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
import { formatDateAr, formatSAR } from '@/lib/utils';

export default function DepositsPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [deposits, setDeposits] = useState<
    Array<{
      id: number;
      receiptNumber: string;
      amount: string;
      paymentMethod: string;
      status: string;
      depositDate: string;
      branch: { nameAr: string };
      vehicle: { vin: string; make: string; model: string };
      customer: { name: string };
    }>
  >([]);
  const [vehicles, setVehicles] = useState<
    Array<{ id: number; branchId: number; vin: string; make: string; model: string; status: string }>
  >([]);
  const [customers, setCustomers] = useState<Array<{ id: number; name: string }>>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    vehicleId: '',
    customerId: '',
    amount: '',
    paymentMethod: 'CASH',
  });

  const load = useCallback(async () => {
    const [dRes, vRes, cRes] = await Promise.all([
      fetch(buildUrl('/api/deposits'), { cache: 'no-store' }),
      fetch(buildUrl('/api/vehicles'), { cache: 'no-store' }),
      fetch('/api/customers', { cache: 'no-store' }),
    ]);
    if (dRes.ok) setDeposits(await dRes.json());
    if (vRes.ok) {
      const all = await vRes.json();
      setVehicles(all.filter((v: { status: string }) => v.status === 'AVAILABLE'));
    }
    if (cRes.ok) setCustomers(await cRes.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const veh = vehicles.find((v) => String(v.id) === form.vehicleId);
    const res = await fetch('/api/deposits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        branchId: veh?.branchId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل تسجيل سند العربون');
      return;
    }
    toast.success('تم إصدار سند العربون وحجز السيارة بنجاح');
    setOpen(false);
    setForm({ vehicleId: '', customerId: '', amount: '', paymentMethod: 'CASH' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">سندات العربون (حجز السيارات)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إثبات مبالغ العربون في حساب 2102 وخصمها تلقائياً عند إصدار فاتورة البيع
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          سند عربون جديد
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>سجل سندات العربون ({deposits.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم السند</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>العميل</TableHead>
                <TableHead>المركبة / VIN</TableHead>
                <TableHead>المبلغ</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deposits.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-slate-400">
                    لا توجد سندات عربون مسجلة.
                  </TableCell>
                </TableRow>
              ) : (
                deposits.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-mono text-xs font-semibold tabular-nums">
                      {d.receiptNumber}
                    </TableCell>
                    <TableCell>{d.branch.nameAr}</TableCell>
                    <TableCell>{d.customer.name}</TableCell>
                    <TableCell className="text-xs">
                      {d.vehicle.make} {d.vehicle.model} ({d.vehicle.vin})
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatSAR(d.amount)}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDateAr(d.depositDate)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          d.status === 'ACTIVE'
                            ? 'reserved'
                            : d.status === 'APPLIED'
                            ? 'available'
                            : 'secondary'
                        }
                      >
                        {d.status === 'ACTIVE'
                          ? 'نشط (محجوزة)'
                          : d.status === 'APPLIED'
                          ? 'تم خصمه بالفاتورة'
                          : d.status}
                      </Badge>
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
            <DialogTitle>إصدار سند عربون حجز</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>السيارة المتاحة *</Label>
              <Select
                value={form.vehicleId}
                onValueChange={(v) => setForm((f) => ({ ...f, vehicleId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر السيارة" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={String(v.id)}>
                      {v.make} {v.model} ({v.vin})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>العميل *</Label>
              <Select
                value={form.customerId}
                onValueChange={(v) => setForm((f) => ({ ...f, customerId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر العميل" />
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>المبلغ *</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>طريقة الدفع</Label>
                <Select
                  value={form.paymentMethod}
                  onValueChange={(v) => setForm((f) => ({ ...f, paymentMethod: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">نقدي</SelectItem>
                    <SelectItem value="BANK_TRANSFER">تحويل بنكي</SelectItem>
                    <SelectItem value="POS">مدى / نقاط بيع</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={!form.vehicleId || !form.customerId}>
                إصدار السند
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
