'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, FileText, MessageCircle, Printer, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge, ZatcaStatusBadge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  JournalPreviewDialog,
  type JournalPreviewLine,
} from '@/components/shared/JournalPreviewDialog';
import {
  SearchableCombobox,
  mapCustomerOptions,
  mapVehicleOptions,
} from '@/components/shared/SearchableCombobox';
import { formatDateAr, formatSAR } from '@/lib/utils';
import { generateQRImageDataUrl } from '@/lib/qr';
import { PrintA4Template } from '@/components/print/DocumentPrintTemplates';
import { buildWhatsAppLink } from '@/lib/notifications/whatsapp';

interface VehicleOption {
  id: number;
  branchId: number;
  vin: string;
  make: string;
  model: string;
  year: number;
  condition: string;
  ownershipType: string;
  status: string;
  suggestedSalePrice?: string | null;
  branch: { id: number; nameAr: string };
  deposits?: Array<{ id: number; amount: string; customer: { id: number; name: string } }>;
}

interface CustomerOption {
  id: number;
  name: string;
  customerType: string;
  taxId: string | null;
  phone: string | null;
}

interface AddOnOption {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  defaultPrice: string;
  vatRate: string;
  isActive: boolean;
}

interface TradeInOption {
  id: number;
  branchId: number;
  vin: string;
  make: string;
  model: string;
  year: number;
  status: string;
  estimatedValue: string;
  approvedValue: string | null;
  customer?: { id: number; name: string };
}

interface InvoiceRecord {
  id: number;
  branchId: number;
  invoiceNumber: string;
  invoiceType: string;
  zatcaSubType: string;
  zatcaStatus: string;
  zatcaUUID: string | null;
  zatcaQR: string | null;
  subtotal: string;
  vatAmount: string;
  totalAmount: string;
  vatScheme: string;
  depositApplied: string;
  issueDate: string;
  branch: { nameAr: string };
  customer?: { name: string; taxId?: string | null; phone?: string | null } | null;
  vehicle?: { vin: string; make: string; model: string; year: number } | null;
}

export default function SalesInvoiceBuilderPage() {
  const searchParams = useSearchParams();
  const preselectedVehicleId = searchParams.get('vehicleId') || '';
  const { auth, activeBranchId, isSalesRep, buildUrl } = useErp();

  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [cashAccounts, setCashAccounts] = useState<
    Array<{ id: number; branchId: number; nameAr: string; type: string }>
  >([]);
  const [addOnProducts, setAddOnProducts] = useState<AddOnOption[]>([]);
  const [tradeIns, setTradeIns] = useState<TradeInOption[]>([]);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<number[]>([]);
  const [tradeInAppraisalId, setTradeInAppraisalId] = useState('');

  const [vehicleId, setVehicleId] = useState(preselectedVehicleId);
  const [customerId, setCustomerId] = useState('');
  const [inlineCustomerName, setInlineCustomerName] = useState('');
  const [inlineCustomerTaxId, setInlineCustomerTaxId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER' | 'CREDIT' | 'FINANCING'>('CASH');
  const [cashAccountId, setCashAccountId] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [vatScheme, setVatScheme] = useState<'STANDARD' | 'PROFIT_MARGIN' | 'ZERO' | 'EXEMPT'>('STANDARD');
  const [commissionRate, setCommissionRate] = useState('0.01');

  const [previewData, setPreviewData] = useState<{
    subtotal: string;
    vatAmount: string;
    totalAmount: string;
    depositApplied: string;
    tradeInApplied?: string;
    addOnsTotal?: string;
    netPayableAfterDeposit: string;
    zatcaSubType: string;
    journalPreview: {
      lines: JournalPreviewLine[];
      totalDebit: string;
      totalCredit: string;
    };
  } | null>(null);
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [printInvoice, setPrintInvoice] = useState<InvoiceRecord | null>(null);
  const [contractInvoice, setContractInvoice] = useState<InvoiceRecord | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const loadAll = useCallback(async () => {
    const [vRes, cRes, iRes, caRes, aoRes, tiRes] = await Promise.all([
      fetch(buildUrl('/api/vehicles'), { cache: 'no-store' }),
      fetch(buildUrl('/api/customers'), { cache: 'no-store' }),
      fetch(buildUrl('/api/invoices'), { cache: 'no-store' }),
      fetch(buildUrl('/api/cash-accounts'), { cache: 'no-store' }),
      fetch('/api/addons', { cache: 'no-store' }),
      fetch(buildUrl('/api/trade-ins'), { cache: 'no-store' }),
    ]);
    if (vRes.ok) {
      const allVehs: VehicleOption[] = await vRes.json();
      const available = allVehs.filter((v) => v.status === 'AVAILABLE' || v.status === 'RESERVED');
      setVehicles(available);
      if (preselectedVehicleId) {
        const pre = available.find((v) => String(v.id) === preselectedVehicleId);
        if (pre) {
          if (pre.suggestedSalePrice) {
            setSalePrice((prev) => prev || pre.suggestedSalePrice || '');
          }
          if (pre.deposits?.[0]?.customer?.id) {
            const depCustId = String(pre.deposits[0].customer.id);
            setCustomerId((prev) => prev || depCustId);
          }
        }
      }
    }
    if (cRes.ok) setCustomers(await cRes.json());
    if (iRes.ok) setInvoices(await iRes.json());
    if (caRes.ok) setCashAccounts(await caRes.json());
    if (aoRes.ok) {
      const aos: AddOnOption[] = await aoRes.json();
      setAddOnProducts(aos.filter((a) => a.isActive));
    }
    if (tiRes.ok) {
      const tis: TradeInOption[] = await tiRes.json();
      setTradeIns(tis.filter((t) => t.status === 'APPROVED'));
    }
  }, [buildUrl, preselectedVehicleId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll, activeBranchId]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => String(v.id) === vehicleId) || null,
    [vehicles, vehicleId]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === customerId) || null,
    [customers, customerId]
  );

  const effectiveVatScheme =
    selectedVehicle && selectedVehicle.condition !== 'USED' && vatScheme === 'PROFIT_MARGIN'
      ? 'STANDARD'
      : vatScheme;

  const handleVehicleChange = (nextVehicleId: string) => {
    setVehicleId(nextVehicleId);
    const nextVeh = vehicles.find((v) => String(v.id) === nextVehicleId);
    if (nextVeh) {
      if (nextVeh.suggestedSalePrice && !salePrice) {
        setSalePrice(nextVeh.suggestedSalePrice);
      }
      if (nextVeh.condition !== 'USED' && vatScheme === 'PROFIT_MARGIN') {
        setVatScheme('STANDARD');
      }
      if (nextVeh.deposits?.[0]?.customer?.id && !customerId) {
        setCustomerId(String(nextVeh.deposits[0].customer.id));
      }
    }
  };

  const effectiveTaxId = selectedCustomer?.taxId || inlineCustomerTaxId;
  const isB2B = effectiveTaxId.trim().length === 15;
  const activeDepositAmount = parseFloat(selectedVehicle?.deposits?.[0]?.amount || '0');

  const branchCashOptions = useMemo(() => {
    if (!selectedVehicle) return cashAccounts;
    return cashAccounts.filter((c) => c.branchId === selectedVehicle.branchId);
  }, [cashAccounts, selectedVehicle]);

  const branchTradeInOptions = useMemo(() => {
    if (!selectedVehicle) return tradeIns;
    return tradeIns.filter((t) => t.branchId === selectedVehicle.branchId);
  }, [tradeIns, selectedVehicle]);

  const toggleAddOn = (id: number) => {
    setSelectedAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  useEffect(() => {
    if (!selectedVehicle || !salePrice || parseFloat(salePrice) <= 0) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/invoices/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicleId: selectedVehicle.id,
            customerId:
              customerId && customerId !== 'NEW_INLINE' ? parseInt(customerId, 10) : null,
            customerTaxId: inlineCustomerTaxId || null,
            salePrice,
            vatScheme: effectiveVatScheme,
            paymentMethod,
            tradeInAppraisalId:
              tradeInAppraisalId && tradeInAppraisalId !== 'NONE'
                ? parseInt(tradeInAppraisalId, 10)
                : null,
            addOns: selectedAddOnIds.map((productId) => ({ productId })),
          }),
        });
        if (res.ok) {
          setPreviewData(await res.json());
        }
      } catch {
        // ignore transient preview error
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [
    selectedVehicle,
    customerId,
    inlineCustomerTaxId,
    salePrice,
    effectiveVatScheme,
    paymentMethod,
    tradeInAppraisalId,
    selectedAddOnIds,
  ]);

  const activePreviewData =
    !selectedVehicle || !salePrice || parseFloat(salePrice) <= 0 ? null : previewData;

  useEffect(() => {
    if (!printInvoice?.zatcaQR) return;
    let cancelled = false;
    generateQRImageDataUrl(printInvoice.zatcaQR).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [printInvoice]);

  const activeQrDataUrl = printInvoice?.zatcaQR ? qrDataUrl : '';

  const handleConfirmSale = async () => {
    if (!selectedVehicle) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: selectedVehicle.branchId,
          vehicleId: selectedVehicle.id,
          customerId:
            customerId && customerId !== 'NEW_INLINE' ? parseInt(customerId, 10) : null,
          customerName:
            customerId && customerId !== 'NEW_INLINE'
              ? undefined
              : inlineCustomerName || 'عميل نقدي',
          customerTaxId:
            customerId && customerId !== 'NEW_INLINE'
              ? undefined
              : inlineCustomerTaxId || null,
          paymentMethod,
          cashAccountId: cashAccountId ? parseInt(cashAccountId, 10) : null,
          salePrice,
          vatScheme: effectiveVatScheme,
          tradeInAppraisalId:
            tradeInAppraisalId && tradeInAppraisalId !== 'NONE'
              ? parseInt(tradeInAppraisalId, 10)
              : null,
          addOns: selectedAddOnIds.map((productId) => ({ productId })),
          commissionRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'فشل اعتماد الفاتورة');
        return;
      }

      toast.success(
        isB2B
          ? 'تم اعتماد الفاتورة وإرسالها للفسح المتزامن (B2B Clearance)'
          : 'تم اعتماد الفاتورة وجدولتها للإبلاغ (B2C Reporting)'
      );
      setPreviewDialogOpen(false);
      setPrintInvoice(data.invoice);
      setVehicleId('');
      setSalePrice('');
      setSelectedAddOnIds([]);
      setTradeInAppraisalId('');
      loadAll();
    } catch {
      toast.error('تعذر الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreditNote = async (inv: InvoiceRecord) => {
    if (!confirm(`هل تريد إصدار إشعار دائن (مرتجع) للفاتورة ${inv.invoiceNumber}؟`)) return;
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: inv.branchId,
          invoiceType: 'CREDIT_NOTE',
          originalInvoiceId: inv.id,
          reason: 'مرتجع مبيعات — إشعار دائن ZATCA 381',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'فشل إصدار الإشعار الدائن');
        return;
      }
      toast.success(`تم إصدار الإشعار الدائن ${data.invoice.invoiceNumber}`);
      loadAll();
    } catch {
      toast.error('خطأ في الاتصال');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">منشئ فاتورة البيع والفوترة الإلكترونية ZATCA</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          تحديد تلقائي لفاتورة B2B / B2C، خصم العربون آلياً، ودعم ضريبة هامش الربح للسيارات المستعملة
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>بيانات الفاتورة والمركبة</CardTitle>
            <CardDescription>
              يتم عزل الترقيم والتسلسل (ICV/PIH) تلقائياً على مستوى فرع السيارة المختارة
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <Label>المركبة (المتاحة أو المحجوزة) *</Label>
              <SearchableCombobox
                value={vehicleId}
                onValueChange={handleVehicleChange}
                options={mapVehicleOptions(vehicles)}
                placeholder="ابحث برقم الشاسيه (VIN) أو اسم السيارة أو اللوحة..."
              />
            </div>

            {activeDepositAmount > 0 && (
              <Alert variant="success">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <AlertTitle>تم اكتشاف عربون نشط لهذه السيارة</AlertTitle>
                  <AlertDescription>
                    سيتم خصم مبلغ <strong className="tabular-nums">{formatSAR(activeDepositAmount)}</strong>{' '}
                    تلقائياً من حساب عربون العملاء (2102) عند اعتماد الفاتورة.
                  </AlertDescription>
                </div>
              </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>العميل أو جهة التمويل</Label>
                <SearchableCombobox
                  value={customerId}
                  onValueChange={setCustomerId}
                  options={mapCustomerOptions(customers)}
                  placeholder="ابحث باسم العميل، الجوال، أو الرقم الضريبي..."
                  actionOption={{
                    value: 'NEW_INLINE',
                    label: '+ إدخال عميل سريع / عميل نقدي',
                    sublabel: 'كتابة الاسم والرقم الضريبي مباشرة دون اختيار عميل مسجل',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label>نوع الفاتورة ZATCA (تلقائي)</Label>
                <div className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center justify-between text-xs">
                  <span>{isB2B ? 'فاتورة ضريبية (B2B Clearance)' : 'فاتورة مبسطة (B2C Reporting)'}</span>
                  <Badge variant={isB2B ? 'in_transit' : 'secondary'}>
                    {isB2B ? '0100000' : '0200000'}
                  </Badge>
                </div>
              </div>
            </div>

            {(!customerId || customerId === 'NEW_INLINE') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-200/80">
                <div className="space-y-1">
                  <Label>اسم العميل</Label>
                  <Input
                    placeholder="عميل نقدي / اسم الشركة"
                    value={inlineCustomerName}
                    onChange={(e) => setInlineCustomerName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>الرقم الضريبي للعميل (15 رقماً لتفعيل B2B)</Label>
                  <Input
                    dir="ltr"
                    maxLength={15}
                    className="font-mono tabular-nums"
                    placeholder="310000000000003"
                    value={inlineCustomerTaxId}
                    onChange={(e) => setInlineCustomerTaxId(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>
                  {effectiveVatScheme === 'PROFIT_MARGIN'
                    ? 'سعر البيع المتفق عليه (شامل هامش الربح) *'
                    : 'سعر البيع (قبل الضريبة) *'}
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  className="tabular-nums font-semibold"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>المعاملة الضريبية</Label>
                <Select
                  value={effectiveVatScheme}
                  onValueChange={(v) =>
                    setVatScheme(v as 'STANDARD' | 'PROFIT_MARGIN' | 'ZERO' | 'EXEMPT')
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STANDARD">خاضعة للضريبة (15%)</SelectItem>
                    {selectedVehicle?.condition === 'USED' && (
                      <SelectItem value="PROFIT_MARGIN">ضريبة هامش الربح (مستعمل)</SelectItem>
                    )}
                    <SelectItem value="ZERO">نسبة صفرية (0%)</SelectItem>
                    <SelectItem value="EXEMPT">معفاة من الضريبة</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>طريقة الدفع</Label>
                <Select
                  value={paymentMethod}
                  onValueChange={(v) =>
                    setPaymentMethod(v as 'CASH' | 'BANK_TRANSFER' | 'CREDIT' | 'FINANCING')
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">نقدي</SelectItem>
                    <SelectItem value="BANK_TRANSFER">تحويل بنكي</SelectItem>
                    <SelectItem value="CREDIT">آجل (ذمم عملاء)</SelectItem>
                    <SelectItem value="FINANCING">تمويل بنكي / شركة تمويل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {vatScheme === 'PROFIT_MARGIN' && (
              <Alert variant="info">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <AlertTitle>تفعيل آلية ضريبة هامش الربح للمستعمل (ZATCA)</AlertTitle>
                  <AlertDescription>
                    تُحتسب الضريبة (15%) على هامش الربح الموجب فقط (سعر البيع − سعر الشراء الأصلي)،
                    ولا تؤثر المصروفات المرسملة على أساس الشراء الأصلي، ولا يظهر مبلغ الضريبة منفصلاً
                    كمطالبة ضريبية للمشتري وفق نظام الهيئة.
                  </AlertDescription>
                </div>
              </Alert>
            )}

            {(paymentMethod === 'CASH' || paymentMethod === 'BANK_TRANSFER') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>الصندوق / الحساب البنكي المستلم</Label>
                  <Select value={cashAccountId} onValueChange={setCashAccountId}>
                    <SelectTrigger>
                      <SelectValue placeholder="الحساب الافتراضي للفرع" />
                    </SelectTrigger>
                    <SelectContent>
                      {branchCashOptions.map((ca) => (
                        <SelectItem key={ca.id} value={String(ca.id)}>
                          {ca.nameAr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>نسبة عمولة المندوب (مثال 0.01 = 1%)</Label>
                  <Input
                    type="number"
                    step="0.001"
                    className="tabular-nums"
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-4">
              <div className="space-y-1.5">
                <Label>سيارة استبدال معتمدة (Trade-In)</Label>
                <Select value={tradeInAppraisalId || 'NONE'} onValueChange={setTradeInAppraisalId}>
                  <SelectTrigger>
                    <SelectValue placeholder="بدون سيارة استبدال" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون استبدال</SelectItem>
                    {branchTradeInOptions.map((ti) => (
                      <SelectItem key={ti.id} value={String(ti.id)}>
                        {ti.make} {ti.model} ({ti.year}) — {formatSAR(ti.approvedValue ?? ti.estimatedValue)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>الإضافات والخدمات (F&amp;I Add-ons)</Label>
                {addOnProducts.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد إضافات مفعّلة.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 bg-slate-50/50">
                    {addOnProducts.map((ao) => {
                      const checked = selectedAddOnIds.includes(ao.id);
                      return (
                        <label
                          key={ao.id}
                          className="flex items-center justify-between gap-2 text-xs cursor-pointer rounded px-1.5 py-1 hover:bg-white"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAddOn(ao.id)}
                              className="rounded border-slate-300"
                            />
                            <span>{ao.nameAr}</span>
                          </span>
                          <span className="font-mono text-slate-600 tabular-nums">
                            {formatSAR(ao.defaultPrice)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 lg:sticky lg:top-20 border-slate-300">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              ملخص الحسابات الحي
            </CardTitle>
            <CardDescription>
              {auth?.name} • {selectedVehicle?.branch.nameAr || 'اختر سيارة'}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">صافي قيمة المبيع</span>
              <span className="font-semibold tabular-nums">
                {activePreviewData ? formatSAR(activePreviewData.subtotal) : '0.00 ر.س'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ضريبة القيمة المضافة</span>
              <span className="font-semibold tabular-nums">
                {activePreviewData ? formatSAR(activePreviewData.vatAmount) : '0.00 ر.س'}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
              <span>إجمالي الفاتورة</span>
              <span className="tabular-nums">
                {activePreviewData ? formatSAR(activePreviewData.totalAmount) : '0.00 ر.س'}
              </span>
            </div>
            {activePreviewData && parseFloat(activePreviewData.addOnsTotal || '0') > 0 && (
              <div className="flex justify-between text-indigo-700">
                <span>إضافات F&amp;I (شامل الضريبة)</span>
                <span className="tabular-nums">{formatSAR(activePreviewData.addOnsTotal || '0')}</span>
              </div>
            )}
            {activePreviewData &&
              (parseFloat(activePreviewData.depositApplied) > 0 ||
                parseFloat(activePreviewData.tradeInApplied || '0') > 0) && (
                <>
                  {parseFloat(activePreviewData.depositApplied) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>خصم العربون المسدد</span>
                      <span className="tabular-nums">-{formatSAR(activePreviewData.depositApplied)}</span>
                    </div>
                  )}
                  {parseFloat(activePreviewData.tradeInApplied || '0') > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>خصم سيارة الاستبدال (Trade-In)</span>
                      <span className="tabular-nums">-{formatSAR(activePreviewData.tradeInApplied || '0')}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-slate-900 bg-slate-50 p-2 rounded-lg">
                    <span>المستحق المتبقي</span>
                    <span className="tabular-nums">
                      {formatSAR(activePreviewData.netPayableAfterDeposit)}
                    </span>
                  </div>
                </>
              )}

            <Button
              className="w-full mt-2"
              size="lg"
              disabled={!activePreviewData || !selectedVehicle}
              onClick={() => setPreviewDialogOpen(true)}
            >
              اعتماد وإرسال إلى ZATCA
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>سجل الفواتير الصادرة ({invoices.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم الفاتورة</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>العميل</TableHead>
                <TableHead>السيارة</TableHead>
                <TableHead>الإجمالي</TableHead>
                <TableHead>حالة ZATCA</TableHead>
                <TableHead>إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.slice(0, 20).map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono text-xs font-semibold tabular-nums">
                    {inv.invoiceNumber}
                  </TableCell>
                  <TableCell>{inv.branch?.nameAr}</TableCell>
                  <TableCell>{inv.customer?.name || 'عميل نقدي'}</TableCell>
                  <TableCell className="text-xs">
                    {inv.vehicle ? (
                      <div>
                        <div>
                          {inv.vehicle.make} {inv.vehicle.model}
                        </div>
                        <div className="font-mono text-slate-400">{inv.vehicle.vin}</div>
                      </div>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums font-semibold">
                    {formatSAR(inv.totalAmount)}
                  </TableCell>
                  <TableCell>
                    <ZatcaStatusBadge status={inv.zatcaStatus} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPrintInvoice(inv)}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        فاتورة
                      </Button>
                      {['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'].includes(inv.invoiceType) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setContractInvoice(inv)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          عقد مبايعة
                        </Button>
                      )}
                      {inv.customer?.phone && (
                        <a
                          href={buildWhatsAppLink(
                            inv.customer.phone,
                            `مرحباً ${inv.customer.name}، صدرت فاتورتكم رقم ${inv.invoiceNumber} بمبلغ ${inv.totalAmount} ر.س من معرض ${inv.branch?.nameAr ?? 'AutoERP'}.`
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          واتساب
                        </a>
                      )}
                      {!isSalesRep &&
                        ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'].includes(inv.invoiceType) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCreditNote(inv)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            إشعار دائن
                          </Button>
                        )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {activePreviewData && (
        <JournalPreviewDialog
          open={previewDialogOpen}
          onOpenChange={setPreviewDialogOpen}
          title="معاينة القيد المحاسبي قبل اعتماد الفاتورة"
          description="راجع أطراف القيد المزدوج (مدين/دائن) قبل الترحيل النهائي وإرسال الفاتورة إلى بوابة فاتورة ZATCA."
          lines={activePreviewData.journalPreview.lines}
          totalDebit={activePreviewData.journalPreview.totalDebit}
          totalCredit={activePreviewData.journalPreview.totalCredit}
          confirmLabel="اعتماد الفاتورة وإرسال إلى ZATCA"
          loading={submitting}
          onConfirm={handleConfirmSale}
        />
      )}

      <Dialog open={!!printInvoice} onOpenChange={(o) => !o && setPrintInvoice(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader className="no-print">
            <DialogTitle>معاينة طباعة الفاتورة الضريبية (PDF/A-3 & QR)</DialogTitle>
          </DialogHeader>
          {printInvoice && (
            <div className="space-y-4 p-2 text-sm">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {printInvoice.zatcaSubType === 'B2B_STANDARD'
                      ? 'فاتورة ضريبية (Tax Invoice)'
                      : 'فاتورة ضريبية مبسطة (Simplified Tax Invoice)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    الفرع: {printInvoice.branch?.nameAr}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    رقم الفاتورة: {printInvoice.invoiceNumber} • التاريخ:{' '}
                    {formatDateAr(printInvoice.issueDate)}
                  </p>
                  {printInvoice.zatcaUUID && (
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                      UUID: {printInvoice.zatcaUUID}
                    </p>
                  )}
                </div>
                {activeQrDataUrl && (
                  <Image
                    src={activeQrDataUrl}
                    alt="ZATCA Phase 2 QR"
                    width={112}
                    height={112}
                    unoptimized
                    className="h-28 w-28 border border-slate-200 rounded-lg p-1"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">العميل: </span>
                  <strong>{printInvoice.customer?.name || 'عميل نقدي'}</strong>
                </div>
                {printInvoice.customer?.taxId && (
                  <div className="tabular-nums">
                    <span className="text-slate-500">الرقم الضريبي: </span>
                    <strong>{printInvoice.customer.taxId}</strong>
                  </div>
                )}
                {printInvoice.vehicle && (
                  <div className="col-span-2">
                    <span className="text-slate-500">المركبة: </span>
                    <strong>
                      {printInvoice.vehicle.make} {printInvoice.vehicle.model} ({printInvoice.vehicle.year})
                      — VIN: {printInvoice.vehicle.vin}
                    </strong>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 border-t border-slate-200 pt-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">المبلغ قبل الضريبة</span>
                  <span className="tabular-nums font-medium">{formatSAR(printInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ضريبة القيمة المضافة</span>
                  <span className="tabular-nums font-medium">{formatSAR(printInvoice.vatAmount)}</span>
                </div>
                <div className="flex justify-between text-base font-bold border-t border-slate-200 pt-2">
                  <span>الإجمالي المستحق</span>
                  <span className="tabular-nums">{formatSAR(printInvoice.totalAmount)}</span>
                </div>
              </div>

              <div className="no-print flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button variant="outline" onClick={() => setPrintInvoice(null)}>
                  إغلاق
                </Button>
                <Button onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  طباعة / حفظ PDF
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!contractInvoice} onOpenChange={(o) => !o && setContractInvoice(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader className="no-print">
            <DialogTitle>عقد مبايعة مركبة (A4 RTL)</DialogTitle>
          </DialogHeader>
          {contractInvoice && (
            <PrintA4Template
              title="عقد مبايعة سيارة نهائي"
              documentNumber={contractInvoice.invoiceNumber}
              branchName={contractInvoice.branch?.nameAr || 'AutoERP'}
              date={formatDateAr(contractInvoice.issueDate)}
              partyLabel="المشتري / الطرف الثاني"
              partyName={contractInvoice.customer?.name || 'عميل نقدي'}
              rows={[
                {
                  label: 'المركبة',
                  value: contractInvoice.vehicle
                    ? `${contractInvoice.vehicle.make} ${contractInvoice.vehicle.model} (${contractInvoice.vehicle.year})`
                    : '—',
                },
                { label: 'رقم الهيكل (VIN)', value: contractInvoice.vehicle?.vin || '—' },
                { label: 'صافي قيمة المبايعة', value: formatSAR(contractInvoice.subtotal) },
                { label: 'ضريبة القيمة المضافة', value: formatSAR(contractInvoice.vatAmount) },
                { label: 'العربون المخصوم', value: formatSAR(contractInvoice.depositApplied) },
              ]}
              totalLabel="إجمالي قيمة العقد"
              totalValue={formatSAR(contractInvoice.totalAmount)}
              notes="يقر المشتري بمعاينة المركبة المعاينة التامة النافية للجهالة واستلامها وفقاً لبيانات الفاتورة الضريبية المرفقة."
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
