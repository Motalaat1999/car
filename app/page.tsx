'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeftRight,
  BadgeDollarSign,
  Car,
  Landmark,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatSAR } from '@/lib/utils';

interface DashboardData {
  role: string;
  kpis: {
    monthlySales: string;
    monthlySalesCount: number;
    monthlyOperatingProfit?: string;
    availableInventoryValue?: string;
    availableVehiclesCount: number;
    pendingBankApprovalsAmount: string;
    pendingBankApprovalsCount: number;
  };
  charts: {
    branchSales: Array<{
      branchId: number;
      branchName: string;
      sales: number;
      profit?: number;
    }>;
    inventoryDistribution: Array<{ name: string; value: number; key: string }>;
  };
  alerts: {
    stagnantVehicles: Array<{
      id: number;
      vin: string;
      make: string;
      model: string;
      year: number;
      branchNameAr: string;
      daysInStock: number;
    }>;
    incomingTransfers: Array<{
      id: number;
      transferNumber: string;
      vehicle: { id: number; vin: string; make: string; model: string; year: number };
      fromBranch: { nameAr: string };
      toBranch: { nameAr: string };
    }>;
    rejectedZatcaInvoices: Array<{
      id: number;
      invoiceNumber: string;
      branchNameAr: string;
      customerName: string;
      totalAmount: string;
      zatcaErrors: string | null;
    }>;
  };
}

const PIE_COLORS = ['#0f172a', '#0ea5e9', '#f59e0b'];

export default function ExecutiveDashboardPage() {
  const { activeBranchId, isSalesRep, buildUrl } = useErp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(buildUrl('/api/dashboard'), { cache: 'no-store' });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard, activeBranchId]);

  const handleRetryZatca = async (invoiceId: number) => {
    setRetryingId(invoiceId);
    try {
      const res = await fetch(buildUrl('/api/zatca/invoices'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success('تمت إعادة إرسال الفاتورة بنجاح إلى هيئة الزكاة');
        loadDashboard();
      } else {
        toast.error(json.error || 'فشل إعادة الإرسال لـ ZATCA');
      }
    } catch {
      toast.error('تعذر الاتصال بخدمة ZATCA');
    } finally {
      setRetryingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Skeleton className="h-80 lg:col-span-2 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">لوحة التحكم التنفيذية</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            نظرة فورية على المبيعات، المخزون، التحويلات بين الفروع، والامتثال الضريبي
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            <RefreshCw className="h-3.5 w-3.5" />
            تحديث
          </Button>
          <Button asChild size="sm">
            <Link href={buildUrl('/sales')}>إصدار فاتورة بيع</Link>
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards (Bento Top Row) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription>مبيعات الشهر</CardDescription>
            <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
              <BadgeDollarSign className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 tabular-nums">
              {formatSAR(data.kpis.monthlySales)}
            </div>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              عدد الفواتير: {data.kpis.monthlySalesCount}
            </p>
          </CardContent>
        </Card>

        {!isSalesRep ? (
          <Card>
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardDescription>صافي الربح التشغيلي (الشهر)</CardDescription>
              <div className="h-8 w-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700">
                <TrendingUp className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-700 tabular-nums">
                {formatSAR(data.kpis.monthlyOperatingProfit)}
              </div>
              <p className="text-xs text-slate-500 mt-1">بعد خصم التكلفة الدفترية للمبيعات</p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardDescription>السيارات المتاحة للبيع</CardDescription>
              <div className="h-8 w-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700">
                <Car className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {data.kpis.availableVehiclesCount} سيارة
              </div>
              <p className="text-xs text-slate-500 mt-1">جاهزة في صالة العرض والحجز</p>
            </CardContent>
          </Card>
        )}

        {!isSalesRep ? (
          <Card>
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardDescription>قيمة المخزون المتاح</CardDescription>
              <div className="h-8 w-8 rounded-lg bg-sky-50 flex items-center justify-center text-sky-700">
                <Car className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {formatSAR(data.kpis.availableInventoryValue)}
              </div>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                إجمالي المركبات: {data.kpis.availableVehiclesCount}
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardDescription>صلاحية العرض</CardDescription>
              <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                <Car className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-lg font-semibold text-slate-900">مندوب مبيعات</div>
              <p className="text-xs text-slate-500 mt-1">بيانات التكلفة والربحية محجوبة وفق السياسة</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription>تعميدات البنوك قيد التحصيل</CardDescription>
            <div className="h-8 w-8 rounded-lg bg-amber-50 flex items-center justify-center text-amber-700">
              <Landmark className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 tabular-nums">
              {formatSAR(data.kpis.pendingBankApprovalsAmount)}
            </div>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              عدد التعميدات المعلقة: {data.kpis.pendingBankApprovalsCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bento Middle Row: Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>مقارنة أداء الفروع (الشهر الحالي)</CardTitle>
            <CardDescription>
              {isSalesRep ? 'إجمالي المبيعات حسب الفرع' : 'مقارنة المبيعات وصافي الربح بين الفروع'}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data.charts.branchSales.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                لا توجد بيانات فروع للعرض
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.branchSales}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="branchName" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="sales" name="المبيعات (ر.س)" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  {!isSalesRep && (
                    <Bar
                      dataKey="profit"
                      name="صافي الربح (ر.س)"
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>توزيع المخزون المتاح</CardTitle>
            <CardDescription>حسب نوع السيارة (جديد / مستعمل / أمانة)</CardDescription>
          </CardHeader>
          <CardContent className="h-72 flex flex-col justify-between">
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.inventoryDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={4}
                  >
                    {data.charts.inventoryDistribution.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center border-t border-slate-100 pt-2">
              {data.charts.inventoryDistribution.map((item, idx) => (
                <div key={item.key}>
                  <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                    />
                    {item.name}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-slate-900">{item.value}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bento Bottom Row: 3 Alert Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Alert 1: Stagnant Vehicles +60 days */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                السيارات الراكدة (+60 يوماً)
              </CardTitle>
              <Badge variant="reserved" className="tabular-nums">
                {data.alerts.stagnantVehicles.length}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.alerts.stagnantVehicles.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                ممتاز! لا توجد سيارات راكدة تتجاوز 60 يوماً.
              </p>
            ) : (
              data.alerts.stagnantVehicles.map((v) => (
                <Link
                  key={v.id}
                  href={buildUrl(`/vehicles/${v.id}`)}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {v.make} {v.model} ({v.year})
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {v.vin} • {v.branchNameAr}
                    </div>
                  </div>
                  <Badge variant="maintenance" className="tabular-nums">
                    {v.daysInStock} يوم
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Alert 2: Incoming Transfers */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ArrowLeftRight className="h-4 w-4 text-sky-600" />
                تحويلات واردة بانتظار الاستلام
              </CardTitle>
              <Badge variant="in_transit" className="tabular-nums">
                {data.alerts.incomingTransfers.length}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.alerts.incomingTransfers.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                لا توجد سيارات قيد التحويل حالياً.
              </p>
            ) : (
              data.alerts.incomingTransfers.map((tr) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {tr.vehicle.make} {tr.vehicle.model} ({tr.transferNumber})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      من {tr.fromBranch.nameAr} ⬅️ {tr.toBranch.nameAr}
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link href={buildUrl('/transfers')}>استلام</Link>
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Alert 3: Rejected ZATCA Invoices */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                فواتير ZATCA المرفوضة
              </CardTitle>
              <Badge variant="danger" className="tabular-nums">
                {data.alerts.rejectedZatcaInvoices.length}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.alerts.rejectedZatcaInvoices.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                جميع الفواتير متوافقة ولا توجد حالات رفض.
              </p>
            ) : (
              data.alerts.rejectedZatcaInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-100 bg-rose-50/40 p-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 tabular-nums">
                      {inv.invoiceNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {inv.customerName} • {formatSAR(inv.totalAmount)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={retryingId === inv.id}
                    onClick={() => handleRetryZatca(inv.id)}
                  >
                    {retryingId === inv.id ? 'جاري...' : 'إعادة إرسال'}
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
