'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { formatDateAr, formatNum, formatSAR } from '@/lib/utils';

interface TbRow {
  id: number;
  code: string;
  nameAr: string;
  type: string;
  debit: string;
  credit: string;
  tbDebit: string;
  tbCredit: string;
  balance: string;
}

interface ReportsResponse {
  trialBalance: TbRow[];
  balanceSheet: {
    assets: string;
    liabilities: string;
    equity: string;
    netIncome: string;
    isBalanced: boolean;
    assetsAccounts: TbRow[];
    liabilitiesAccounts: TbRow[];
    equityAccounts: TbRow[];
  };
  incomeStatement: {
    totalRevenues: string;
    totalExpenses: string;
    netIncome: string;
    accounts: Array<{ id: number; code: string; nameAr: string; type: string; balance: string }>;
  };
  cashFlow: {
    beginningCash: string;
    totalInflows: string;
    totalOutflows: string;
    netCashFlow: string;
    endingCash: string;
    breakdown: Array<{ sourceType: string; inflow: string; outflow: string }>;
  };
  branchComparison: Array<{
    branchId: number;
    branchNameAr: string;
    salesCount: number;
    salesRevenue: string;
    netProfit?: string;
    inventoryValue?: string;
    availableVehiclesCount: number;
  }>;
}

export default function FinancialReportsPage() {
  const { auth, activeBranchId, isSalesRep, buildUrl } = useErp();
  const now = new Date();
  const [startDate, setStartDate] = useState(
    new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0]
  );
  const [endDate, setEndDate] = useState(now.toISOString().split('T')[0]);
  const [mode, setMode] = useState<string>(
    activeBranchId === 'ALL' ? 'ALL_CONSOLIDATED' : 'SINGLE_BRANCH'
  );
  const [data, setData] = useState<ReportsResponse | null>(null);

  const [glSheetOpen, setGlSheetOpen] = useState(false);
  const [glData, setGlData] = useState<{
    account: { code: string; nameAr: string };
    openingBalance: string;
    closingBalance: string;
    lines: Array<{
      id: number;
      entryNumber: string;
      entryDate: string;
      branchNameAr: string;
      description: string;
      vin: string | null;
      debit: string;
      credit: string;
      runningBalance: string;
    }>;
  } | null>(null);

  const loadReports = useCallback(async () => {
    const res = await fetch(
      buildUrl('/api/reports', {
        scope: 'statements',
        mode,
        startDate,
        endDate,
        asOfDate: endDate,
      }),
      { cache: 'no-store' }
    );
    if (res.ok) setData(await res.json());
  }, [buildUrl, mode, startDate, endDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports, activeBranchId]);

  const openDrillDown = async (accountId: number) => {
    setGlSheetOpen(true);
    setGlData(null);
    const res = await fetch(
      buildUrl('/api/reports/gl', {
        accountId: String(accountId),
        startDate,
        endDate,
      }),
      { cache: 'no-store' }
    );
    if (res.ok) setGlData(await res.json());
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['الكود', 'اسم الحساب', 'المدين', 'الدائن', 'الرصيد'],
      ...data.trialBalance.map((r) => [r.code, r.nameAr, r.tbDebit, r.tbCredit, r.balance]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financial-report-${endDate}.csv`;
    a.click();
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">القوائم المالية والتقارير المحاسبية</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            اضغط على أي حساب لفتح دفتر الأستاذ التفصيلي (Drill-down) داخل اللوحة الجانبية
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            تصدير Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            طباعة PDF
          </Button>
        </div>
      </div>

      <Card className="no-print sticky top-16 z-20">
        <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <Label>من تاريخ</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>إلى تاريخ</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>وضع العرض</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {auth?.isSuperAdmin && (
                  <SelectItem value="ALL_CONSOLIDATED">الكل (قوائم مجمّعة)</SelectItem>
                )}
                <SelectItem value="SINGLE_BRANCH">الفرع المحدد فقط</SelectItem>
                {auth?.isSuperAdmin && (
                  <SelectItem value="BRANCH_COMPARISON">مقارنة بين الفروع</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={loadReports}>تحديث التقرير</Button>
        </CardContent>
      </Card>

      {data && (
        <Tabs defaultValue="tb">
          <TabsList className="no-print flex-wrap">
            <TabsTrigger value="tb">ميزان المراجعة</TabsTrigger>
            <TabsTrigger value="is">قائمة الدخل</TabsTrigger>
            <TabsTrigger value="bs">الميزانية العمومية</TabsTrigger>
            <TabsTrigger value="cf">التدفقات النقدية</TabsTrigger>
            <TabsTrigger value="cmp">مقارنة الفروع</TabsTrigger>
          </TabsList>

          <TabsContent value="tb">
            <Card>
              <CardHeader>
                <CardTitle>ميزان المراجعة (حتى {endDate})</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>الكود</TableHead>
                      <TableHead>اسم الحساب</TableHead>
                      <TableHead className="text-end">مدين</TableHead>
                      <TableHead className="text-end">دائن</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.trialBalance.map((row) => (
                      <TableRow
                        key={row.id}
                        className="cursor-pointer"
                        onClick={() => openDrillDown(row.id)}
                      >
                        <TableCell className="font-mono text-xs tabular-nums">{row.code}</TableCell>
                        <TableCell className="font-medium text-slate-900 underline-offset-4 hover:underline">
                          {row.nameAr}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">
                          {parseFloat(row.tbDebit) > 0 ? formatNum(row.tbDebit) : '—'}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">
                          {parseFloat(row.tbCredit) > 0 ? formatNum(row.tbCredit) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="is">
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>قائمة الدخل</CardTitle>
                  <CardDescription>
                    الفترة من {startDate} إلى {endDate}
                  </CardDescription>
                </div>
                <Badge variant="available" className="text-sm py-1 px-3 tabular-nums">
                  صافي الدخل: {formatSAR(data.incomeStatement.netIncome)}
                </Badge>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>الكود</TableHead>
                      <TableHead>الحساب</TableHead>
                      <TableHead>النوع</TableHead>
                      <TableHead className="text-end">الرصيد</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.incomeStatement.accounts.map((acc) => (
                      <TableRow
                        key={acc.id}
                        className="cursor-pointer"
                        onClick={() => openDrillDown(acc.id)}
                      >
                        <TableCell className="font-mono text-xs tabular-nums">{acc.code}</TableCell>
                        <TableCell className="font-medium hover:underline">{acc.nameAr}</TableCell>
                        <TableCell>
                          <Badge variant={acc.type === 'REVENUE' ? 'available' : 'secondary'}>
                            {acc.type === 'REVENUE' ? 'إيراد' : 'مصروف/تكلفة'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-end tabular-nums font-semibold">
                          {formatSAR(acc.balance)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="bs">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>الأصول</CardTitle>
                  <span className="font-bold tabular-nums">{formatSAR(data.balanceSheet.assets)}</span>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {data.balanceSheet.assetsAccounts.map((a) => (
                    <div
                      key={a.id}
                      onClick={() => openDrillDown(a.id)}
                      className="flex justify-between py-1.5 border-b border-slate-100 cursor-pointer hover:bg-slate-50 px-1 rounded"
                    >
                      <span>
                        {a.code} — {a.nameAr}
                      </span>
                      <span className="tabular-nums font-medium">{formatSAR(a.balance)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>الالتزامات وحقوق الملكية</CardTitle>
                  <Badge variant={data.balanceSheet.isBalanced ? 'available' : 'danger'}>
                    {data.balanceSheet.isBalanced ? 'متزنة' : 'غير متزنة'}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {[...data.balanceSheet.liabilitiesAccounts, ...data.balanceSheet.equityAccounts].map(
                    (a) => (
                      <div
                        key={a.id}
                        onClick={() => openDrillDown(a.id)}
                        className="flex justify-between py-1.5 border-b border-slate-100 cursor-pointer hover:bg-slate-50 px-1 rounded"
                      >
                        <span>
                          {a.code} — {a.nameAr}
                        </span>
                        <span className="tabular-nums font-medium">{formatSAR(a.balance)}</span>
                      </div>
                    )
                  )}
                  <div className="flex justify-between py-1.5 font-semibold text-emerald-700">
                    <span>صافي ربح الفترة المرحّل</span>
                    <span className="tabular-nums">{formatSAR(data.balanceSheet.netIncome)}</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="cf">
            <Card>
              <CardHeader>
                <CardTitle>قائمة التدفقات النقدية (الطريقة المباشرة)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-xs text-slate-500">رصيد النقدية أول المدة</div>
                    <div className="font-bold tabular-nums mt-1">
                      {formatSAR(data.cashFlow.beginningCash)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-3">
                    <div className="text-xs text-emerald-700">التدفقات الداخلة</div>
                    <div className="font-bold tabular-nums text-emerald-700 mt-1">
                      {formatSAR(data.cashFlow.totalInflows)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-3">
                    <div className="text-xs text-rose-700">التدفقات الخارجة</div>
                    <div className="font-bold tabular-nums text-rose-700 mt-1">
                      {formatSAR(data.cashFlow.totalOutflows)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 text-white p-3">
                    <div className="text-xs text-slate-300">رصيد النقدية آخر المدة</div>
                    <div className="font-bold tabular-nums mt-1">
                      {formatSAR(data.cashFlow.endingCash)}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cmp">
            <Card>
              <CardHeader>
                <CardTitle>مقارنة أداء الفروع</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>الفرع</TableHead>
                      <TableHead>عدد المبيعات</TableHead>
                      <TableHead>إيراد المبيعات</TableHead>
                      {!isSalesRep && <TableHead>صافي الربح</TableHead>}
                      {!isSalesRep && <TableHead>قيمة المخزون</TableHead>}
                      <TableHead>السيارات المتاحة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.branchComparison.map((b) => (
                      <TableRow key={b.branchId}>
                        <TableCell className="font-semibold">{b.branchNameAr}</TableCell>
                        <TableCell className="tabular-nums">{b.salesCount}</TableCell>
                        <TableCell className="tabular-nums">{formatSAR(b.salesRevenue)}</TableCell>
                        {!isSalesRep && (
                          <TableCell className="tabular-nums font-semibold text-emerald-700">
                            {formatSAR(b.netProfit)}
                          </TableCell>
                        )}
                        {!isSalesRep && (
                          <TableCell className="tabular-nums">{formatSAR(b.inventoryValue)}</TableCell>
                        )}
                        <TableCell className="tabular-nums">{b.availableVehiclesCount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      <Sheet open={glSheetOpen} onOpenChange={setGlSheetOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              دفتر الأستاذ التفصيلي —{' '}
              {glData ? `${glData.account.code} (${glData.account.nameAr})` : 'جاري التحميل...'}
            </SheetTitle>
          </SheetHeader>
          {glData && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">الرصيد الافتتاحي</div>
                  <div className="font-bold tabular-nums">{formatSAR(glData.openingBalance)}</div>
                </div>
                <div className="rounded-lg bg-slate-900 text-white p-3">
                  <div className="text-xs text-slate-300">الرصيد الختامي</div>
                  <div className="font-bold tabular-nums">{formatSAR(glData.closingBalance)}</div>
                </div>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>التاريخ / القيد</TableHead>
                    <TableHead>البيان</TableHead>
                    <TableHead className="text-end">مدين</TableHead>
                    <TableHead className="text-end">دائن</TableHead>
                    <TableHead className="text-end">الرصيد</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {glData.lines.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs">
                        <div className="font-mono font-semibold tabular-nums">
                          {l.entryNumber}
                        </div>
                        <div className="text-slate-400 tabular-nums">
                          {formatDateAr(l.entryDate)} • {l.branchNameAr}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>{l.description}</div>
                        {l.vin && <div className="font-mono text-slate-400">{l.vin}</div>}
                      </TableCell>
                      <TableCell className="text-end tabular-nums text-emerald-700">
                        {parseFloat(l.debit) > 0 ? formatNum(l.debit) : '—'}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {parseFloat(l.credit) > 0 ? formatNum(l.credit) : '—'}
                      </TableCell>
                      <TableCell className="text-end tabular-nums font-semibold">
                        {formatNum(l.runningBalance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
