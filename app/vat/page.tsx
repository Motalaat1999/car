'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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

interface VatData {
  periodSummary: {
    salesStandard: string;
    salesMargin: string;
    salesZeroExempt: string;
    outputVat: string;
    purchasesTotal: string;
    inputVat: string;
    netVatPayable: string;
  };
  openBalances: {
    vatInput: string;
    vatOutput: string;
    vatPayable: string;
    netToSettle: string;
  };
  settlementPreview: {
    lines: JournalPreviewLine[];
    totalDebit: string;
    totalCredit: string;
  } | null;
  settledReturns: Array<{
    id: number;
    netVat: string;
    status: string;
    settledAt: string;
    branch?: { nameAr: string } | null;
  }>;
}

export default function VatReturnPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [data, setData] = useState<VatData | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [settling, setSettling] = useState(false);

  const loadVat = useCallback(async () => {
    const res = await fetch(buildUrl('/api/vat/settle'), { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadVat();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadVat, activeBranchId]);

  const handleSettle = async () => {
    if (activeBranchId === 'ALL') {
      toast.error('يرجى اختيار فرع محدد لإقفال الفترة الضريبية وتوليد قيد التسوية.');
      return;
    }
    setSettling(true);
    try {
      const res = await fetch('/api/vat/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branchId: parseInt(activeBranchId, 10) }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل إقفال الفترة الضريبية');
        return;
      }
      toast.success('تم إقفال الفترة الضريبية وتوليد قيد التسوية بنجاح');
      setPreviewOpen(false);
      loadVat();
    } finally {
      setSettling(false);
    }
  };

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الإقرار الضريبي والمخالصة (VAT)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            ملخص ضريبة القيمة المضافة للمبيعات القياسية وهامش الربح والمشتريات مع إقفال الفترة
          </p>
        </div>
        <Button
          disabled={!data.settlementPreview || activeBranchId === 'ALL'}
          onClick={() => setPreviewOpen(true)}
        >
          <FileCheck2 className="h-4 w-4" />
          إقفال الفترة وتوليد قيد التسوية
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>ضريبة المخرجات (مبيعات + هامش ربح)</CardDescription>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {formatSAR(data.openBalances.vatOutput)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>ضريبة المدخلات القابلة للاسترداد</CardDescription>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-emerald-700">
            {formatSAR(data.openBalances.vatInput)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>صافي الضريبة المستحقة للتسوية</CardDescription>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-rose-700">
            {formatSAR(data.openBalances.netToSettle)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>تفاصيل الإقرار الضريبي للفترة</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span>المبيعات الخاضعة للنسبة القياسية (15%)</span>
            <span className="tabular-nums font-semibold">
              {formatSAR(data.periodSummary.salesStandard)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span>وعاء مبيعات هامش الربح للمستعمل</span>
            <span className="tabular-nums font-semibold">
              {formatSAR(data.periodSummary.salesMargin)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span>المبيعات الصفرية والمعفاة</span>
            <span className="tabular-nums font-semibold">
              {formatSAR(data.periodSummary.salesZeroExempt)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span>إجمالي المشتريات والمصروفات</span>
            <span className="tabular-nums font-semibold">
              {formatSAR(data.periodSummary.purchasesTotal)}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>سجل الفترات الضريبية المقفلة</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الفرع</TableHead>
                <TableHead>صافي الضريبة المسواة</TableHead>
                <TableHead>تاريخ الإقفال</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.settledReturns.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-8 text-slate-400">
                    لا توجد فترات ضريبية مقفلة حتى الآن.
                  </TableCell>
                </TableRow>
              ) : (
                data.settledReturns.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.branch?.nameAr || 'مجمّع'}</TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatSAR(r.netVat)}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDateAr(r.settledAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="available">{r.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {data.settlementPreview && (
        <JournalPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          title="معاينة قيد إقفال وتسوية الفترة الضريبية"
          lines={data.settlementPreview.lines}
          totalDebit={data.settlementPreview.totalDebit}
          totalCredit={data.settlementPreview.totalCredit}
          confirmLabel="تأكيد إقفال الفترة الضريبية"
          loading={settling}
          onConfirm={handleSettle}
        />
      )}
    </div>
  );
}
