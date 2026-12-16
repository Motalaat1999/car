'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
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
import {
  JournalPreviewDialog,
  type JournalPreviewLine,
} from '@/components/shared/JournalPreviewDialog';
import { formatDateAr, formatSAR } from '@/lib/utils';

interface TransferRow {
  id: number;
  transferNumber: string;
  fromBranchId: number;
  toBranchId: number;
  status: string;
  transportCost: string;
  notes: string | null;
  dispatchedAt: string;
  receivedAt: string | null;
  vehicle: {
    id: number;
    vin: string;
    make: string;
    model: string;
    year: number;
    condition: string;
    originalPurchasePrice?: string;
    capitalizedExpenses?: string;
  };
  fromBranch: { id: number; code: string; nameAr: string };
  toBranch: { id: number; code: string; nameAr: string };
  dispatcher: { name: string };
  receiver?: { name: string } | null;
}

export default function TransfersPage() {
  const { auth, activeBranchId, isSalesRep, buildUrl } = useErp();
  const [transfers, setTransfers] = useState<TransferRow[]>([]);
  const [vehicles, setVehicles] = useState<
    Array<{
      id: number;
      branchId: number;
      vin: string;
      make: string;
      model: string;
      condition: string;
      status: string;
      originalPurchasePrice?: string;
      capitalizedExpenses?: string;
      branch: { nameAr: string };
    }>
  >([]);
  const [cashAccounts, setCashAccounts] = useState<
    Array<{ id: number; branchId: number; nameAr: string }>
  >([]);

  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchForm, setDispatchForm] = useState({ vehicleId: '', toBranchId: '', notes: '' });
  const [dispatchPreviewOpen, setDispatchPreviewOpen] = useState(false);

  const [receiveTarget, setReceiveTarget] = useState<TransferRow | null>(null);
  const [receiveForm, setReceiveForm] = useState({
    transportCost: '0',
    cashAccountId: '',
    notes: '',
  });
  const [receivePreviewOpen, setReceivePreviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    const [tRes, vRes, cRes] = await Promise.all([
      fetch(buildUrl('/api/transfers'), { cache: 'no-store' }),
      fetch(buildUrl('/api/vehicles'), { cache: 'no-store' }),
      fetch(buildUrl('/api/cash-accounts'), { cache: 'no-store' }),
    ]);
    if (tRes.ok) setTransfers(await tRes.json());
    if (vRes.ok) {
      const allV = await vRes.json();
      setVehicles(allV.filter((v: { status: string }) => v.status === 'AVAILABLE'));
    }
    if (cRes.ok) setCashAccounts(await cRes.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData, activeBranchId]);

  const branchIdsInView =
    activeBranchId === 'ALL'
      ? auth?.allowedBranchIds || []
      : [parseInt(activeBranchId, 10)];

  const outgoing = transfers.filter((t) => branchIdsInView.includes(t.fromBranchId));
  const incoming = transfers.filter((t) => branchIdsInView.includes(t.toBranchId));

  const selectedDispatchVeh = vehicles.find((v) => String(v.id) === dispatchForm.vehicleId);
  const dispatchBookVal = selectedDispatchVeh
    ? parseFloat(selectedDispatchVeh.originalPurchasePrice || '0') +
      parseFloat(selectedDispatchVeh.capitalizedExpenses || '0')
    : 0;

  const dispatchPreviewLines: JournalPreviewLine[] =
    selectedDispatchVeh && dispatchBookVal > 0
      ? [
          {
            accountCode: '1107',
            accountNameAr: 'سيارات في الطريق (ترانزيت)',
            debit: dispatchBookVal.toFixed(2),
            credit: '0.00',
            description: `ترانزيت - ${selectedDispatchVeh.vin}`,
          },
          {
            accountCode: selectedDispatchVeh.condition === 'USED' ? '1106' : '1105',
            accountNameAr:
              selectedDispatchVeh.condition === 'USED'
                ? 'مخزون السيارات المستعملة'
                : 'مخزون السيارات الجديدة',
            debit: '0.00',
            credit: dispatchBookVal.toFixed(2),
            description: `صرف من ${selectedDispatchVeh.branch.nameAr}`,
          },
        ]
      : [];

  const receiveBookVal = receiveTarget
    ? parseFloat(receiveTarget.vehicle.originalPurchasePrice || '0') +
      parseFloat(receiveTarget.vehicle.capitalizedExpenses || '0')
    : 0;
  const transportCostNum = parseFloat(receiveForm.transportCost || '0') || 0;
  const receiveTotal = receiveBookVal + transportCostNum;

  const receivePreviewLines: JournalPreviewLine[] = receiveTarget
    ? [
        {
          accountCode: receiveTarget.vehicle.condition === 'USED' ? '1106' : '1105',
          accountNameAr:
            receiveTarget.vehicle.condition === 'USED'
              ? 'مخزون السيارات المستعملة (الفرع المستلم)'
              : 'مخزون السيارات الجديدة (الفرع المستلم)',
          debit: receiveTotal.toFixed(2),
          credit: '0.00',
          description: `استلام ${receiveTarget.vehicle.vin}`,
        },
        ...(receiveBookVal > 0
          ? [
              {
                accountCode: '1107',
                accountNameAr: 'سيارات في الطريق (ترانزيت)',
                debit: '0.00',
                credit: receiveBookVal.toFixed(2),
                description: `إقفال ترانزيت ${receiveTarget.transferNumber}`,
              },
            ]
          : []),
        ...(transportCostNum > 0
          ? [
              {
                accountCode: '1101',
                accountNameAr: 'الصندوق / الحساب البنكي (تكلفة السطحة)',
                debit: '0.00',
                credit: transportCostNum.toFixed(2),
                description: 'رسملة تكلفة النقل على المصاريف المرسملة',
              },
            ]
          : []),
      ]
    : [];

  const handleDispatchConfirm = async () => {
    if (!selectedDispatchVeh) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: selectedDispatchVeh.id,
          fromBranchId: selectedDispatchVeh.branchId,
          toBranchId: parseInt(dispatchForm.toBranchId, 10),
          notes: dispatchForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل صرف التحويل');
        return;
      }
      toast.success(`تم إصدار التحويل ${json.transferNumber} وترحيل قيد الترانزيت`);
      setDispatchPreviewOpen(false);
      setDispatchOpen(false);
      setDispatchForm({ vehicleId: '', toBranchId: '', notes: '' });
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiveConfirm = async () => {
    if (!receiveTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/transfers/${receiveTarget.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transportCost: receiveForm.transportCost || '0',
          cashAccountId: receiveForm.cashAccountId
            ? parseInt(receiveForm.cashAccountId, 10)
            : null,
          notes: receiveForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل تأكيد الاستلام');
        return;
      }
      toast.success('تم تأكيد استلام السيارة ونقل العهدة للفرع بنجاح');
      setReceivePreviewOpen(false);
      setReceiveTarget(null);
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (t: TransferRow) => {
    if (!confirm(`إلغاء التحويل ${t.transferNumber} وعكس قيد الترانزيت؟`)) return;
    const res = await fetch(`/api/transfers/${t.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'إلغاء التحويل وإعادة السيارة للفرع المرسل' }),
    });
    if (res.ok) {
      toast.success('تم إلغاء التحويل وعكس القيد');
      loadData();
    } else {
      const j = await res.json();
      toast.error(j.error || 'فشل الإلغاء');
    }
  };

  const renderTable = (rows: TransferRow[], isIncomingTab: boolean) => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>رقم التحويل</TableHead>
          <TableHead>المركبة / VIN</TableHead>
          <TableHead>من فرع</TableHead>
          <TableHead>إلى فرع</TableHead>
          <TableHead>تكلفة السطحة</TableHead>
          <TableHead>التاريخ</TableHead>
          <TableHead>الحالة</TableHead>
          <TableHead>إجراءات</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={8} className="text-center py-10 text-slate-400">
              لا توجد تحويلات في هذا القسم.
            </TableCell>
          </TableRow>
        ) : (
          rows.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="font-mono text-xs font-semibold tabular-nums">
                {t.transferNumber}
              </TableCell>
              <TableCell>
                <div className="font-medium">
                  {t.vehicle.make} {t.vehicle.model} ({t.vehicle.year})
                </div>
                <div className="font-mono text-xs text-slate-500">{t.vehicle.vin}</div>
              </TableCell>
              <TableCell>{t.fromBranch.nameAr}</TableCell>
              <TableCell>{t.toBranch.nameAr}</TableCell>
              <TableCell className="tabular-nums">{formatSAR(t.transportCost)}</TableCell>
              <TableCell className="tabular-nums text-xs text-slate-500">
                {formatDateAr(t.dispatchedAt)}
              </TableCell>
              <TableCell>
                <Badge
                  variant={
                    t.status === 'RECEIVED'
                      ? 'available'
                      : t.status === 'IN_TRANSIT'
                      ? 'in_transit'
                      : 'danger'
                  }
                >
                  {t.status === 'RECEIVED'
                    ? 'تم الاستلام'
                    : t.status === 'IN_TRANSIT'
                    ? 'في الطريق'
                    : 'ملغى'}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-1.5">
                  {isIncomingTab && t.status === 'IN_TRANSIT' && !isSalesRep && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setReceiveTarget(t);
                        setReceiveForm({ transportCost: '0', cashAccountId: '', notes: '' });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      تأكيد الاستلام
                    </Button>
                  )}
                  {!isIncomingTab && t.status === 'IN_TRANSIT' && !isSalesRep && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCancel(t)}
                    >
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                      إلغاء
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">التحويلات بين الفروع</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إدارة نقل السيارات عبر الحساب الوسيط (1107 - سيارات في الطريق) ورسملة تكلفة السطحة
          </p>
        </div>

        {!isSalesRep && (
          <Button onClick={() => setDispatchOpen(true)}>
            <Plus className="h-4 w-4" />
            أمر تحويل جديد
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-5">
          <Tabs defaultValue="incoming">
            <TabsList>
              <TabsTrigger value="incoming">
                التحويلات الواردة ({incoming.length})
              </TabsTrigger>
              <TabsTrigger value="outgoing">
                التحويلات الصادرة ({outgoing.length})
              </TabsTrigger>
            </TabsList>
            <TabsContent value="incoming">{renderTable(incoming, true)}</TabsContent>
            <TabsContent value="outgoing">{renderTable(outgoing, false)}</TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4" />
              صرف سيارة للتحويل بين الفروع
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>السيارة المتاحة *</Label>
              <Select
                value={dispatchForm.vehicleId}
                onValueChange={(v) => setDispatchForm((f) => ({ ...f, vehicleId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر السيارة" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={String(v.id)}>
                      {v.make} {v.model} ({v.vin}) — [{v.branch.nameAr}]
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>الفرع المستلم *</Label>
              <Select
                value={dispatchForm.toBranchId}
                onValueChange={(v) => setDispatchForm((f) => ({ ...f, toBranchId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الفرع المستلم" />
                </SelectTrigger>
                <SelectContent>
                  {auth?.branches
                    .filter((b) => b.branchId !== selectedDispatchVeh?.branchId)
                    .map((b) => (
                      <SelectItem key={b.branchId} value={String(b.branchId)}>
                        {b.branchNameAr}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ملاحظات الشحن</Label>
              <Textarea
                value={dispatchForm.notes}
                onChange={(e) => setDispatchForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDispatchOpen(false)}>
                إلغاء
              </Button>
              <Button
                disabled={!dispatchForm.vehicleId || !dispatchForm.toBranchId}
                onClick={() => {
                  if (dispatchPreviewLines.length > 0) setDispatchPreviewOpen(true);
                  else handleDispatchConfirm();
                }}
              >
                معاينة القيد وصرف التحويل
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!receiveTarget} onOpenChange={(o) => !o && setReceiveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تأكيد استلام السيارة في {receiveTarget?.toBranch.nameAr}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-900">
                {receiveTarget?.vehicle.make} {receiveTarget?.vehicle.model} (
                {receiveTarget?.vehicle.vin})
              </div>
              <div className="text-slate-500">
                مرسلة من: {receiveTarget?.fromBranch.nameAr} • رقم: {receiveTarget?.transferNumber}
              </div>
            </div>
            <div className="space-y-1">
              <Label>تكلفة السطحة والنقل (تُرسمل على المصاريف دون تغيير سعر الشراء الأصلي)</Label>
              <Input
                type="number"
                step="0.01"
                className="tabular-nums"
                value={receiveForm.transportCost}
                onChange={(e) =>
                  setReceiveForm((f) => ({ ...f, transportCost: e.target.value }))
                }
              />
            </div>
            {transportCostNum > 0 && (
              <div className="space-y-1">
                <Label>الصندوق / الحساب المسدد للسطحة</Label>
                <Select
                  value={receiveForm.cashAccountId}
                  onValueChange={(v) => setReceiveForm((f) => ({ ...f, cashAccountId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="الصندوق الافتراضي" />
                  </SelectTrigger>
                  <SelectContent>
                    {cashAccounts
                      .filter((c) => c.branchId === receiveTarget?.toBranchId)
                      .map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.nameAr}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label>ملاحظات الفحص عند الاستلام</Label>
              <Textarea
                value={receiveForm.notes}
                onChange={(e) => setReceiveForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReceiveTarget(null)}>
                إلغاء
              </Button>
              <Button
                onClick={() => {
                  if (receivePreviewLines.length > 0) setReceivePreviewOpen(true);
                  else handleReceiveConfirm();
                }}
              >
                معاينة قيد الاستلام والتأكيد
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <JournalPreviewDialog
        open={dispatchPreviewOpen}
        onOpenChange={setDispatchPreviewOpen}
        title="معاينة قيد صرف التحويل (1107)"
        lines={dispatchPreviewLines}
        totalDebit={dispatchBookVal.toFixed(2)}
        totalCredit={dispatchBookVal.toFixed(2)}
        confirmLabel="تأكيد الصرف"
        loading={submitting}
        onConfirm={handleDispatchConfirm}
      />

      <JournalPreviewDialog
        open={receivePreviewOpen}
        onOpenChange={setReceivePreviewOpen}
        title="معاينة قيد استلام التحويل ونقل العهدة"
        lines={receivePreviewLines}
        totalDebit={receiveTotal.toFixed(2)}
        totalCredit={receiveTotal.toFixed(2)}
        confirmLabel="تأكيد الاستلام والترحيل"
        loading={submitting}
        onConfirm={handleReceiveConfirm}
      />
    </div>
  );
}
