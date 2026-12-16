'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, ZatcaStatusBadge } from '@/components/ui/badge';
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

interface ZatcaUnit {
  branchId: number;
  branchNameAr: string;
  branchCode: string;
  egsSerial: string;
  modelName: string;
  crn: string;
  vatNumber: string;
  vatName: string;
  location: string;
  environment: string;
  status: string;
  icv: number;
  hasPrivateKey: boolean;
  hasComplianceCsid: boolean;
  hasProductionCsid: boolean;
  certificateExpiry: string | null;
  stats: { pending: number; rejected: number; cleared: number };
}

interface ZatcaInvoice {
  id: number;
  branchNameAr: string;
  invoiceNumber: string;
  zatcaSubType: string;
  zatcaStatus: string;
  zatcaICV: number | null;
  totalAmount: string;
  customerName: string;
  issueDate: string;
  zatcaErrors: string | null;
}

export default function ZatcaCenterPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [units, setUnits] = useState<ZatcaUnit[]>([]);
  const [invoices, setInvoices] = useState<ZatcaInvoice[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<ZatcaUnit | null>(null);
  const [otp, setOtp] = useState('');
  const [unitForm, setUnitForm] = useState({
    egsSerial: '',
    crn: '',
    vatNumber: '',
    vatName: '',
    location: '',
    environment: 'SANDBOX',
  });
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const [uRes, iRes] = await Promise.all([
      fetch(buildUrl('/api/zatca/units'), { cache: 'no-store' }),
      fetch(buildUrl('/api/zatca/invoices'), { cache: 'no-store' }),
    ]);
    if (uRes.ok) setUnits(await uRes.json());
    if (iRes.ok) {
      const json = await iRes.json();
      setInvoices(json.invoices || []);
    }
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData, activeBranchId]);

  const openConfig = (unit: ZatcaUnit) => {
    setSelectedUnit(unit);
    setUnitForm({
      egsSerial: unit.egsSerial,
      crn: unit.crn,
      vatNumber: unit.vatNumber,
      vatName: unit.vatName,
      location: unit.location,
      environment: unit.environment,
    });
    setOtp('');
  };

  const runUnitAction = async (action: string, payload?: unknown) => {
    if (!selectedUnit) return;
    setBusy(true);
    try {
      const res = await fetch('/api/zatca/units', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: selectedUnit.branchId,
          action,
          payload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشلت العملية');
        return;
      }
      toast.success('تم تنفيذ الإجراء بنجاح');
      setSelectedUnit(json.unit);
      loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSyncQueue = async () => {
    setBusy(true);
    try {
      const res = await fetch(buildUrl('/api/zatca/sync'), { method: 'POST' });
      const json = await res.json();
      toast.success(
        `تمت معالجة ${json.processedCount ?? 0} فاتورة (${json.queueMode})`
      );
      loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRetryInvoice = async (invoiceId: number) => {
    setBusy(true);
    try {
      const res = await fetch('/api/zatca/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      });
      const json = await res.json();
      if (res.ok && json.success) toast.success('تم إرسال الفاتورة بنجاح');
      else toast.error(json.error || 'رفضت الهيئة الفاتورة');
      loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            مركز الفوترة الإلكترونية (ZATCA Phase 2)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إدارة وحدات التشفير والشهادات المستقلة (EGS Units) لكل فرع مع عزل تسلسل ICV و PIH
          </p>
        </div>
        <Button variant="outline" onClick={handleSyncQueue} disabled={busy}>
          <RefreshCw className="h-4 w-4" />
          مزامنة الطابور المعلق (B2C)
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {units.map((u) => (
          <Card key={u.branchId}>
            <CardHeader className="pb-3 flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-800" />
                  {u.branchNameAr}
                </CardTitle>
                <CardDescription className="font-mono text-xs mt-1">
                  {u.egsSerial} • ICV: {u.icv}
                </CardDescription>
              </div>
              <Badge
                variant={
                  u.status === 'PRODUCTION_READY'
                    ? 'available'
                    : u.status === 'COMPLIANCE_CHECKED'
                    ? 'in_transit'
                    : 'reserved'
                }
              >
                {u.status}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                <div>
                  <div className="text-slate-500">معتمدة</div>
                  <div className="font-bold text-emerald-700 tabular-nums text-sm">
                    {u.stats.cleared}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">معلقة</div>
                  <div className="font-bold text-amber-700 tabular-nums text-sm">
                    {u.stats.pending}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">مرفوضة</div>
                  <div className="font-bold text-rose-700 tabular-nums text-sm">
                    {u.stats.rejected}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>البيئة: {u.environment}</span>
                <span>الرقم الضريبي: {u.vatNumber || 'غير محدد'}</span>
              </div>

              <Button
                variant="outline"
                className="w-full"
                onClick={() => openConfig(u)}
              >
                <KeyRound className="h-3.5 w-3.5" />
                إعداد / تجديد شهادة الفرع (OTP)
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>سجل إرسالات ZATCA</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الفاتورة</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>النوع</TableHead>
                <TableHead>ICV</TableHead>
                <TableHead>العميل</TableHead>
                <TableHead>الإجمالي</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>إجراء</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono text-xs font-semibold tabular-nums">
                    {inv.invoiceNumber}
                  </TableCell>
                  <TableCell>{inv.branchNameAr}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {inv.zatcaSubType === 'B2B_STANDARD' ? 'B2B Clearance' : 'B2C Reporting'}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{inv.zatcaICV ?? '—'}</TableCell>
                  <TableCell>{inv.customerName}</TableCell>
                  <TableCell className="tabular-nums font-medium">
                    {formatSAR(inv.totalAmount)}
                  </TableCell>
                  <TableCell>
                    <ZatcaStatusBadge status={inv.zatcaStatus} />
                  </TableCell>
                  <TableCell>
                    {['PENDING', 'QUEUED', 'REJECTED'].includes(inv.zatcaStatus) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => handleRetryInvoice(inv.id)}
                      >
                        <Send className="h-3.5 w-3.5" />
                        إرسال
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!selectedUnit} onOpenChange={(o) => !o && setSelectedUnit(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>تفعيل وحدة ZATCA — {selectedUnit?.branchNameAr}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>اسم المنشأة الضريبي</Label>
                <Input
                  value={unitForm.vatName}
                  onChange={(e) => setUnitForm((f) => ({ ...f, vatName: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>الرقم الضريبي (15 رقماً)</Label>
                <Input
                  dir="ltr"
                  className="font-mono tabular-nums"
                  value={unitForm.vatNumber}
                  onChange={(e) => setUnitForm((f) => ({ ...f, vatNumber: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>السجل التجاري</Label>
                <Input
                  dir="ltr"
                  className="font-mono tabular-nums"
                  value={unitForm.crn}
                  onChange={(e) => setUnitForm((f) => ({ ...f, crn: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>البيئة</Label>
                <Select
                  value={unitForm.environment}
                  onValueChange={(v) => setUnitForm((f) => ({ ...f, environment: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SANDBOX">Sandbox (تجريبي)</SelectItem>
                    <SelectItem value="SIMULATION">Simulation (محاكاة)</SelectItem>
                    <SelectItem value="PRODUCTION">Production (إنتاج فعلي)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => runUnitAction('save_info', unitForm)}
              >
                1. حفظ البيانات
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => runUnitAction('generate_csr')}
              >
                2. توليد مفتاح التشفير و CSR
              </Button>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <Label>رمز التحقق OTP من بوابة فاتورة (6 أرقام)</Label>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  className="font-mono tabular-nums"
                  placeholder="123345"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
                <Button
                  size="sm"
                  disabled={busy || !otp}
                  onClick={() => runUnitAction('get_compliance_csid', { otp })}
                >
                  3. استخراج Compliance CSID
                </Button>
              </div>
              <Button
                className="w-full"
                disabled={busy || !selectedUnit?.hasComplianceCsid}
                onClick={() => runUnitAction('get_production_csid')}
              >
                4. ترقية واستخراج شهادة الإنتاج (Production CSID)
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
