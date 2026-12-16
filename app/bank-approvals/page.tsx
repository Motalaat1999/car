'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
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

export default function BankApprovalsPage() {
  const { activeBranchId, isSalesRep, buildUrl } = useErp();
  const [approvals, setApprovals] = useState<
    Array<{
      id: number;
      approvalNumber: string;
      bankName: string;
      approvedAmount: string;
      status: string;
      approvedAt: string;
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
    bankName: '',
    approvedAmount: '',
  });

  const load = useCallback(async () => {
    const [aRes, vRes, cRes] = await Promise.all([
      fetch(buildUrl('/api/bank-approvals'), { cache: 'no-store' }),
      fetch(buildUrl('/api/vehicles'), { cache: 'no-store' }),
      fetch('/api/customers', { cache: 'no-store' }),
    ]);
    if (aRes.ok) setApprovals(await aRes.json());
    if (vRes.ok) {
      const all = await vRes.json();
      setVehicles(
        all.filter((v: { status: string }) => v.status === 'AVAILABLE' || v.status === 'RESERVED')
      );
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
    const res = await fetch('/api/bank-approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        branchId: veh?.branchId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل تسجيل التعميد البنكي');
      return;
    }
    toast.success('تم تسجيل التعميد البنكي بنجاح');
    setOpen(false);
    setForm({ vehicleId: '', customerId: '', bankName: '', approvedAmount: '' });
    load();
  };

  const markCollected = async (id: number) => {
    const res = await fetch('/api/bank-approvals', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: 'COLLECTED' }),
    });
    if (res.ok) {
      toast.success('تم تحديث حالة التعميد إلى محصّل');
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">التعميدات البنكية وشركات التمويل</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            متابعة موافقات البنوك والتعميدات قيد التحصيل حتى الإيداع النهائي
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          إضافة تعميد بنكي
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>التعميدات المسجلة ({approvals.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم التعميد</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>الجهة الممولة</TableHead>
                <TableHead>العميل</TableHead>
                <TableHead>السيارة</TableHead>
                <TableHead>المبلغ المعتمد</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>إجراء</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approvals.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-10 text-slate-400">
                    لا توجد تعميدات بنكية مسجلة حالياً.
                  </TableCell>
                </TableRow>
              ) : (
                approvals.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs font-semibold tabular-nums">
                      {a.approvalNumber}
                    </TableCell>
                    <TableCell>{a.branch.nameAr}</TableCell>
                    <TableCell>{a.bankName}</TableCell>
                    <TableCell>{a.customer.name}</TableCell>
                    <TableCell className="text-xs">
                      {a.vehicle.make} {a.vehicle.model} ({a.vehicle.vin})
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatSAR(a.approvedAmount)}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDateAr(a.approvedAt)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          a.status === 'COLLECTED'
                            ? 'available'
                            : a.status === 'PENDING'
                            ? 'reserved'
                            : 'in_transit'
                        }
                      >
                        {a.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {!isSalesRep && a.status !== 'COLLECTED' && (
                        <Button size="sm" variant="outline" onClick={() => markCollected(a.id)}>
                          <Check className="h-3.5 w-3.5" />
                          تأكيد التحصيل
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تسجيل تعميد بنكي جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>المركبة *</Label>
              <Select
                value={form.vehicleId}
                onValueChange={(v) => setForm((f) => ({ ...f, vehicleId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر المركبة" />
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
              <Label>العميل المستفيد *</Label>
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
                <Label>اسم البنك / شركة التمويل *</Label>
                <Input
                  required
                  placeholder="مصرف الراجحي / البنك الأهلي..."
                  value={form.bankName}
                  onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>مبلغ التعميد *</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  value={form.approvedAmount}
                  onChange={(e) => setForm((f) => ({ ...f, approvedAmount: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={!form.vehicleId || !form.customerId}>
                حفظ التعميد
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
