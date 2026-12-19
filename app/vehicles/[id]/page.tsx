'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  BadgeDollarSign,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Plus,
  QrCode,
  Receipt,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, VehicleStatusBadge } from '@/components/ui/badge';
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
import { Skeleton } from '@/components/ui/skeleton';
import { JournalPreviewDialog, type JournalPreviewLine } from '@/components/shared/JournalPreviewDialog';
import { BrandLogo, type CarBrandInfo } from '@/components/shared/BrandLogo';
import { WindowQrSticker } from '@/components/vehicles/WindowQrSticker';
import {
  SearchableCombobox,
  mapCustomerOptions,
} from '@/components/shared/SearchableCombobox';
import { formatDateAr, formatSAR } from '@/lib/utils';

interface VehicleDetail {
  id: number;
  branchId: number;
  brandId?: number | null;
  brand?: CarBrandInfo | null;
  vin: string;
  plateNumber: string | null;
  make: string;
  model: string;
  year: number;
  color: string;
  condition: string;
  ownershipType: string;
  mileage: number;
  originalPurchasePrice?: string;
  capitalizedExpenses?: string;
  suggestedSalePrice?: string | null;
  status: string;
  purchaseDate: string;
  notes?: string | null;
  branch: { id: number; code: string; nameAr: string };
  supplier?: { id: number; name: string } | null;
  consignor?: { id: number; name: string } | null;
  expenses: Array<{
    id: number;
    category: string;
    description: string;
    amount: string;
    vatAmount: string;
    isCapitalized: boolean;
    expenseDate: string;
  }>;
  transfers: Array<{
    id: number;
    transferNumber: string;
    status: string;
    transportCost: string;
    dispatchedAt: string;
    receivedAt: string | null;
    fromBranch: { nameAr: string };
    toBranch: { nameAr: string };
  }>;
  deposits: Array<{
    id: number;
    receiptNumber: string;
    amount: string;
    status: string;
    depositDate: string;
    customer: { name: string };
  }>;
  invoices: Array<{
    id: number;
    invoiceNumber: string;
    invoiceType: string;
    totalAmount: string;
    netProfit?: string;
    issueDate: string;
    customer?: { name: string } | null;
  }>;
}

export default function VehicleProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { auth, isSalesRep, buildUrl } = useErp();

  const [vehicle, setVehicle] = useState<VehicleDetail | null>(null);
  const [customers, setCustomers] = useState<
    Array<{ id: number; name: string; phone?: string | null; taxId?: string | null; customerType?: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  // Action Modals
  const [depositOpen, setDepositOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferPreviewOpen, setTransferPreviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [depositForm, setDepositForm] = useState({
    customerId: '',
    amount: '',
    paymentMethod: 'CASH',
    notes: '',
  });

  const [expenseForm, setExpenseForm] = useState({
    category: 'MAINTENANCE',
    description: '',
    amount: '',
    vatRate: '0.15',
    isCapitalized: true,
    paymentMethod: 'CASH',
  });

  const [transferForm, setTransferForm] = useState({
    toBranchId: '',
    notes: '',
  });

  const [pdiSteps, setPdiSteps] = useState<
    Array<{
      id: number;
      stage: string;
      status: string;
      cost: string;
      notes: string | null;
      completedAt: string | null;
    }>
  >([]);
  const [newPdiStage, setNewPdiStage] = useState('INSPECTION');
  const [newPdiCost, setNewPdiCost] = useState('0');
  const [newPdiNotes, setNewPdiNotes] = useState('');

  const [mediaItems, setMediaItems] = useState<
    Array<{ id: number; url: string; mediaType: string; isPrimary: boolean }>
  >([]);
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [newMediaPrimary, setNewMediaPrimary] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vRes, cRes, pdiRes, mediaRes] = await Promise.all([
        fetch(buildUrl(`/api/vehicles/${params.id}`), { cache: 'no-store' }),
        fetch(buildUrl('/api/customers'), { cache: 'no-store' }),
        fetch(buildUrl(`/api/vehicles/${params.id}/reconditioning`), { cache: 'no-store' }),
        fetch(buildUrl(`/api/vehicles/${params.id}/media`), { cache: 'no-store' }),
      ]);
      if (vRes.ok) setVehicle(await vRes.json());
      if (cRes.ok) setCustomers(await cRes.json());
      if (pdiRes.ok) setPdiSteps(await pdiRes.json());
      if (mediaRes.ok) setMediaItems(await mediaRes.json());
    } finally {
      setLoading(false);
    }
  }, [buildUrl, params.id]);

  const handleAddPdi = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/vehicles/${params.id}/reconditioning`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: newPdiStage,
        status: 'COMPLETED',
        cost: Number(newPdiCost || 0),
        notes: newPdiNotes || undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر تسجيل مرحلة التجهيز');
    toast.success('تم تسجيل مرحلة التجهيز (PDI)');
    setNewPdiCost('0');
    setNewPdiNotes('');
    void loadData();
  };

  const handleCompletePdi = async (stepId: number) => {
    const res = await fetch(`/api/vehicles/${params.id}/reconditioning`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId, status: 'COMPLETED' }),
    });
    if (res.ok) {
      toast.success('تم إكمال المرحلة');
      void loadData();
    }
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMediaUrl.trim()) return;
    const presignRes = await fetch('/api/media/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: `vehicles/${params.id}`,
        filename: 'vehicle-photo.jpg',
        contentType: 'image/jpeg',
      }),
    });
    const presignData = presignRes.ok ? await presignRes.json() : { fileKey: `manual-${Date.now()}` };
    const res = await fetch(`/api/vehicles/${params.id}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileKey: presignData.fileKey || `manual-${Date.now()}`,
        url: newMediaUrl.trim(),
        mediaType: 'IMAGE',
        isPrimary: newMediaPrimary,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر حفظ الصورة');
    toast.success('تمت إضافة وسائط المركبة');
    setNewMediaUrl('');
    void loadData();
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  if (!vehicle) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-slate-500">
          السيارة غير موجودة أو لا تملك صلاحية الوصول إلى فرعها.
        </CardContent>
      </Card>
    );
  }

  const origCost = parseFloat(vehicle.originalPurchasePrice || '0');
  const capExp = parseFloat(vehicle.capitalizedExpenses || '0');
  const totalBookCost = origCost + capExp;

  const otherBranches =
    auth?.branches.filter((b) => b.branchId !== vehicle.branchId) || [];

  const transferPreviewLines: JournalPreviewLine[] =
    vehicle.ownershipType === 'OWNED' && totalBookCost > 0
      ? [
          {
            accountCode: '1107',
            accountNameAr: 'سيارات في الطريق (ترانزيت)',
            debit: totalBookCost.toFixed(2),
            credit: '0.00',
            description: `صرف تحويل ${vehicle.vin}`,
          },
          {
            accountCode: vehicle.condition === 'USED' ? '1106' : '1105',
            accountNameAr:
              vehicle.condition === 'USED'
                ? 'مخزون السيارات المستعملة'
                : 'مخزون السيارات الجديدة',
            debit: '0.00',
            credit: totalBookCost.toFixed(2),
            description: `إخراج من مخزون ${vehicle.branch.nameAr}`,
          },
        ]
      : [];

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositForm.customerId) {
      toast.error('يرجى البحث واختيار العميل.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: vehicle.branchId,
          vehicleId: vehicle.id,
          customerId: parseInt(depositForm.customerId, 10),
          amount: depositForm.amount,
          paymentMethod: depositForm.paymentMethod,
          notes: depositForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل تسجيل العربون');
        return;
      }
      toast.success('تم حجز السيارة وإصدار سند العربون بنجاح');
      setDepositOpen(false);
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/vehicles/${vehicle.id}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(expenseForm),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل إضافة المصروف');
        return;
      }
      toast.success('تم تسجيل المصروف وترحيل القيد بنجاح');
      setExpenseOpen(false);
      setExpenseForm({
        category: 'MAINTENANCE',
        description: '',
        amount: '',
        vatRate: '0.15',
        isCapitalized: true,
        paymentMethod: 'CASH',
      });
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferConfirm = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: vehicle.id,
          fromBranchId: vehicle.branchId,
          toBranchId: parseInt(transferForm.toBranchId, 10),
          notes: transferForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'فشل إصدار أمر التحويل');
        return;
      }
      toast.success('تم صرف السيارة للتحويل وتوليد قيد الترانزيت (1107)');
      setTransferPreviewOpen(false);
      setTransferOpen(false);
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Quick Action Bar */}
      <Card className="overflow-hidden border-slate-200/90">
        <div
          className="h-1.5 w-full"
          style={{
            background: vehicle.brand?.accentHex
              ? `linear-gradient(90deg, ${vehicle.brand.accentHex}, #0f172a)`
              : 'linear-gradient(90deg, #0f172a, #334155)',
          }}
        />
        <CardContent className="pt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo brand={vehicle.brand} make={vehicle.make} size="xl" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {vehicle.make} {vehicle.model} ({vehicle.year})
                </h1>
                <VehicleStatusBadge status={vehicle.status} />
                <Badge variant="secondary">{vehicle.branch.nameAr}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {vehicle.brand && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    {vehicle.brand.nameEn}
                    {vehicle.brand.country ? ` • ${vehicle.brand.country}` : ''}
                  </span>
                )}
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  VIN: {vehicle.vin}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(vehicle.vin);
                    toast.success('تم نسخ VIN');
                  }}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                {vehicle.plateNumber && <span>• اللوحة: {vehicle.plateNumber}</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {vehicle.status === 'AVAILABLE' && (
              <Button variant="outline" size="sm" onClick={() => setDepositOpen(true)}>
                <Receipt className="h-4 w-4" />
                حجز بعربون
              </Button>
            )}

            {!isSalesRep && vehicle.status !== 'SOLD' && (
              <Button variant="outline" size="sm" onClick={() => setExpenseOpen(true)}>
                <Wrench className="h-4 w-4" />
                إضافة مصروف
              </Button>
            )}

            {!isSalesRep && vehicle.status === 'AVAILABLE' && otherBranches.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
                <ArrowLeftRight className="h-4 w-4" />
                تحويل لفرع
              </Button>
            )}

            {(vehicle.status === 'AVAILABLE' || vehicle.status === 'RESERVED') && (
              <Button
                size="sm"
                onClick={() =>
                  router.push(buildUrl('/sales', { vehicleId: String(vehicle.id) }))
                }
              >
                <BadgeDollarSign className="h-4 w-4" />
                إصدار فاتورة بيع
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="specs">
        <TabsList>
          <TabsTrigger value="specs">البيانات والمرفقات</TabsTrigger>
          {!isSalesRep && <TabsTrigger value="costing">بطاقة التكلفة والربحية</TabsTrigger>}
          <TabsTrigger value="pdi">التجهيز والفحص (PDI)</TabsTrigger>
          <TabsTrigger value="media">الوسائط وملصق QR</TabsTrigger>
          <TabsTrigger value="timeline">سجل الحركات الزمني</TabsTrigger>
        </TabsList>

        <TabsContent value="specs">
          <Card>
            <CardHeader>
              <CardTitle>المواصفات والبيانات الأساسية</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              <div className="rounded-lg bg-slate-50 p-3 flex items-center gap-3">
                <BrandLogo brand={vehicle.brand} make={vehicle.make} size="md" />
                <div>
                  <div className="text-xs text-slate-500">الشركة المصنعة</div>
                  <div className="font-semibold mt-0.5">
                    {vehicle.brand ? `${vehicle.brand.nameAr} (${vehicle.brand.nameEn})` : vehicle.make}
                  </div>
                  {vehicle.brand?.country && (
                    <div className="text-[11px] text-slate-400">{vehicle.brand.country}</div>
                  )}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs text-slate-500">التصنيف والملكية</div>
                <div className="font-semibold mt-1">
                  {vehicle.condition === 'NEW' ? 'جديدة' : 'مستعملة'} •{' '}
                  {vehicle.ownershipType === 'CONSIGNMENT' ? 'سيارة أمانة' : 'مملوكة للمعرض'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs text-slate-500">اللون والممشى</div>
                <div className="font-semibold mt-1 tabular-nums">
                  {vehicle.color} • {vehicle.mileage.toLocaleString('en-US')} كم
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs text-slate-500">تاريخ الدخول للمخزون</div>
                <div className="font-semibold mt-1 tabular-nums">
                  {formatDateAr(vehicle.purchaseDate)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs text-slate-500">السعر المقترح للبيع</div>
                <div className="font-semibold mt-1 tabular-nums">
                  {vehicle.suggestedSalePrice ? formatSAR(vehicle.suggestedSalePrice) : 'غير محدد'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
                <div className="text-xs text-slate-500">ملاحظات</div>
                <div className="font-medium mt-1">{vehicle.notes || 'لا توجد ملاحظات'}</div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {!isSalesRep && (
          <TabsContent value="costing">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>ملخص التكلفة الدفترية</CardTitle>
                  <CardDescription>
                    المصاريف المرسملة لا تغير سعر الشراء الأصلي لحساب هامش الربح
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500">سعر الشراء الأصلي</span>
                    <span className="font-semibold tabular-nums">{formatSAR(origCost)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500">المصاريف المرسملة (صيانة/سطحة)</span>
                    <span className="font-semibold tabular-nums">{formatSAR(capExp)}</span>
                  </div>
                  <div className="flex justify-between py-2 text-base font-bold text-slate-900">
                    <span>إجمالي التكلفة الدفترية</span>
                    <span className="tabular-nums">{formatSAR(totalBookCost)}</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>تفاصيل مصروفات المركبة ({vehicle.expenses.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {vehicle.expenses.length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">
                      لا توجد مصروفات مسجلة على هذه السيارة.
                    </p>
                  ) : (
                    vehicle.expenses.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm"
                      >
                        <div>
                          <div className="font-medium text-slate-900">{exp.description}</div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {formatDateAr(exp.expenseDate)} • {exp.category} •{' '}
                            {exp.isCapitalized ? 'مرسمل على التكلفة' : 'مصروف تشغيلي'}
                          </div>
                        </div>
                        <span className="font-semibold tabular-nums">{formatSAR(exp.amount)}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        )}

        <TabsContent value="pdi">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {!isSalesRep && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Wrench className="h-4 w-4" />
                    إضافة مرحلة تجهيز (PDI)
                  </CardTitle>
                  <CardDescription>
                    عند الإكمال بتكلفة &gt; 0 تُرسمل تلقائياً على تكلفة المركبة
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddPdi} className="space-y-3">
                    <div className="space-y-1">
                      <Label>المرحلة</Label>
                      <Select value={newPdiStage} onValueChange={setNewPdiStage}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="INSPECTION">فحص مبدئي (INSPECTION)</SelectItem>
                          <SelectItem value="MECHANICAL">صيانة ميكانيكية (MECHANICAL)</SelectItem>
                          <SelectItem value="BODY_PAINT">سمكرة ودهان (BODY_PAINT)</SelectItem>
                          <SelectItem value="DETAILING">تلميع وتجهيز (DETAILING)</SelectItem>
                          <SelectItem value="PHOTOGRAPHY">تصوير المعرض (PHOTOGRAPHY)</SelectItem>
                          <SelectItem value="READY">جاهزة للعرض (READY)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>التكلفة المرسملة (ر.س)</Label>
                      <Input type="number" step="0.01" value={newPdiCost} onChange={(e) => setNewPdiCost(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>ملاحظات</Label>
                      <Input value={newPdiNotes} onChange={(e) => setNewPdiNotes(e.target.value)} />
                    </div>
                    <Button type="submit" className="w-full">
                      <Plus className="h-4 w-4 ml-1" />
                      اعتماد مرحلة التجهيز
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            <Card className={isSalesRep ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <CardHeader>
                <CardTitle className="text-base">سجل مراحل التجهيز ({pdiSteps.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {pdiSteps.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">لا توجد مراحل تجهيز مسجلة.</p>
                ) : (
                  pdiSteps.map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                      <div>
                        <div className="font-semibold">{s.stage}</div>
                        <div className="text-xs text-slate-500">{s.notes || '—'}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs">{formatSAR(s.cost)}</span>
                        <Badge variant={s.status === 'COMPLETED' ? 'available' : 'reserved'}>{s.status}</Badge>
                        {s.status !== 'COMPLETED' && !isSalesRep && (
                          <Button size="sm" variant="outline" onClick={() => void handleCompletePdi(s.id)}>
                            <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
                            إكمال
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="media">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ImageIcon className="h-4 w-4" />
                  صور ووسائط المركبة ({mediaItems.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddMedia} className="flex flex-wrap gap-2">
                  <Input
                    dir="ltr"
                    className="flex-1 min-w-[220px]"
                    placeholder="https://... رابط صورة المركبة"
                    value={newMediaUrl}
                    onChange={(e) => setNewMediaUrl(e.target.value)}
                  />
                  <label className="flex items-center gap-1.5 text-xs px-2">
                    <input
                      type="checkbox"
                      checked={newMediaPrimary}
                      onChange={(e) => setNewMediaPrimary(e.target.checked)}
                    />
                    صورة رئيسية
                  </label>
                  <Button type="submit" size="sm">إضافة صورة</Button>
                </form>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {mediaItems.map((m) => (
                    <div key={m.id} className="rounded-lg border overflow-hidden bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.url} alt="Vehicle media" className="h-32 w-full object-cover" />
                      <div className="p-1.5 flex items-center justify-between text-[11px] text-slate-600">
                        <span>{m.mediaType}</span>
                        {m.isPrimary ? <Badge variant="available">رئيسية</Badge> : null}
                      </div>
                    </div>
                  ))}
                  {mediaItems.length === 0 && (
                    <div className="col-span-full py-6 text-center text-xs text-slate-400">
                      لا توجد صور مضافة بعد — أضف رابط صورة لتظهر في المعرض الرقمي.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <QrCode className="h-4 w-4" />
                  ملصق زجاج المعرض (QR)
                </CardTitle>
              </CardHeader>
              <CardContent className="flex justify-center">
                <WindowQrSticker
                  vehicleId={vehicle.id}
                  make={vehicle.make}
                  model={vehicle.model}
                  year={vehicle.year}
                  priceText={vehicle.suggestedSalePrice ? formatSAR(vehicle.suggestedSalePrice) : undefined}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="timeline">
          <Card>
            <CardHeader>
              <CardTitle>سجل الحركات والعمليات</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {vehicle.transfers.map((tr) => (
                <div key={`tr-${tr.id}`} className="rounded-lg border border-slate-100 p-3 flex justify-between">
                  <div>
                    <div className="font-semibold">
                      تحويل بين الفروع ({tr.transferNumber})
                    </div>
                    <div className="text-xs text-slate-500">
                      من {tr.fromBranch.nameAr} ⬅️ {tr.toBranch.nameAr}
                    </div>
                  </div>
                  <Badge variant={tr.status === 'RECEIVED' ? 'available' : 'in_transit'}>
                    {tr.status}
                  </Badge>
                </div>
              ))}
              {vehicle.deposits.map((dep) => (
                <div key={`dep-${dep.id}`} className="rounded-lg border border-slate-100 p-3 flex justify-between">
                  <div>
                    <div className="font-semibold">عربون حجز ({dep.receiptNumber})</div>
                    <div className="text-xs text-slate-500">
                      العميل: {dep.customer.name} • {formatDateAr(dep.depositDate)}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">{formatSAR(dep.amount)}</span>
                </div>
              ))}
              {vehicle.invoices.map((inv) => (
                <div key={`inv-${inv.id}`} className="rounded-lg border border-slate-100 p-3 flex justify-between">
                  <div>
                    <div className="font-semibold">فاتورة ({inv.invoiceNumber})</div>
                    <div className="text-xs text-slate-500">
                      {inv.customer?.name || 'عميل نقدي'} • {formatDateAr(inv.issueDate)}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">{formatSAR(inv.totalAmount)}</span>
                </div>
              ))}
              {vehicle.transfers.length === 0 &&
                vehicle.deposits.length === 0 &&
                vehicle.invoices.length === 0 && (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    لا توجد حركات مسجلة لهذه السيارة حتى الآن.
                  </p>
                )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Deposit Modal */}
      <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حجز السيارة بعربون</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDepositSubmit} className="space-y-4">
            <div className="space-y-1">
              <Label>العميل *</Label>
              <SearchableCombobox
                value={depositForm.customerId}
                onValueChange={(v) => setDepositForm((f) => ({ ...f, customerId: v }))}
                options={mapCustomerOptions(customers)}
                placeholder="ابحث باسم العميل، الجوال، أو الرقم الضريبي..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>مبلغ العربون *</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  value={depositForm.amount}
                  onChange={(e) => setDepositForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>طريقة الدفع</Label>
                <Select
                  value={depositForm.paymentMethod}
                  onValueChange={(v) => setDepositForm((f) => ({ ...f, paymentMethod: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">نقدي</SelectItem>
                    <SelectItem value="BANK_TRANSFER">تحويل بنكي</SelectItem>
                    <SelectItem value="POS">نقاط بيع (مدى)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>ملاحظات</Label>
              <Textarea
                value={depositForm.notes}
                onChange={(e) => setDepositForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDepositOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={submitting || !depositForm.customerId}>
                {submitting ? 'جاري الحفظ...' : 'إصدار سند العربون'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Expense Modal */}
      <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة مصروف على المركبة</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleExpenseSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>التصنيف</Label>
                <Select
                  value={expenseForm.category}
                  onValueChange={(v) => setExpenseForm((f) => ({ ...f, category: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MAINTENANCE">صيانة</SelectItem>
                    <SelectItem value="TRANSPORT">سطحة ونقل</SelectItem>
                    <SelectItem value="CLEANING">تلميع وتجهيز</SelectItem>
                    <SelectItem value="REGISTRATION">لوحات واستمارة</SelectItem>
                    <SelectItem value="OTHER">أخرى</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>المبلغ (قبل الضريبة) *</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  className="tabular-nums"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>الوصف *</Label>
              <Input
                required
                value={expenseForm.description}
                onChange={(e) => setExpenseForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setExpenseOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'جاري الترحيل...' : 'تسجيل المصروف'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer Modal */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تحويل السيارة إلى فرع آخر</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>الفرع المستلم *</Label>
              <Select
                value={transferForm.toBranchId}
                onValueChange={(v) => setTransferForm((f) => ({ ...f, toBranchId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الفرع المستلم" />
                </SelectTrigger>
                <SelectContent>
                  {otherBranches.map((b) => (
                    <SelectItem key={b.branchId} value={String(b.branchId)}>
                      {b.branchNameAr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ملاحظات السطحة / التحويل</Label>
              <Textarea
                value={transferForm.notes}
                onChange={(e) => setTransferForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTransferOpen(false)}>
                إلغاء
              </Button>
              <Button
                disabled={!transferForm.toBranchId}
                onClick={() => setTransferPreviewOpen(true)}
              >
                معاينة القيد وصرف التحويل
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <JournalPreviewDialog
        open={transferPreviewOpen}
        onOpenChange={setTransferPreviewOpen}
        title="معاينة قيد التحويل إلى سيارات في الطريق (1107)"
        description={`سيتم تغيير حالة المركبة (${vehicle.vin}) إلى IN_TRANSIT وتوليد القيد التالي:`}
        lines={transferPreviewLines}
        totalDebit={totalBookCost.toFixed(2)}
        totalCredit={totalBookCost.toFixed(2)}
        confirmLabel="تأكيد الصرف والترحيل"
        loading={submitting}
        onConfirm={handleTransferConfirm}
      />
    </div>
  );
}
