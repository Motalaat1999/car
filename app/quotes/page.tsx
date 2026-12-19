'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Plus, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  SearchableCombobox,
  mapVehicleOptions,
} from '@/components/shared/SearchableCombobox';
import { formatDateAr, formatSAR } from '@/lib/utils';
import { PrintA4Template } from '@/components/print/DocumentPrintTemplates';
import { buildWhatsAppLink } from '@/lib/notifications/whatsapp';

export default function QuotesPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [quotes, setQuotes] = useState<
    Array<{
      id: number;
      quoteNumber: string;
      customerName: string;
      customerPhone: string | null;
      totalAmount: string;
      validUntil: string;
      status: string;
      branch: { nameAr: string };
      vehicle: { vin: string; make: string; model: string; year: number };
    }>
  >([]);
  const [vehicles, setVehicles] = useState<
    Array<{
      id: number;
      branchId: number;
      vin: string;
      plateNumber?: string | null;
      make: string;
      model: string;
      year?: number;
      status: string;
      branch?: { nameAr: string };
    }>
  >([]);
  const [open, setOpen] = useState(false);
  const [printQuote, setPrintQuote] = useState<(typeof quotes)[number] | null>(null);
  const [form, setForm] = useState({
    vehicleId: '',
    customerName: '',
    customerPhone: '',
    quotedPrice: '',
  });

  const load = useCallback(async () => {
    const [qRes, vRes] = await Promise.all([
      fetch(buildUrl('/api/quotes'), { cache: 'no-store' }),
      fetch(buildUrl('/api/vehicles'), { cache: 'no-store' }),
    ]);
    if (qRes.ok) setQuotes(await qRes.json());
    if (vRes.ok) {
      const all = await vRes.json();
      setVehicles(all.filter((v: { status: string }) => v.status === 'AVAILABLE'));
    }
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleId) {
      toast.error('يرجى البحث واختيار المركبة.');
      return;
    }
    const veh = vehicles.find((v) => String(v.id) === form.vehicleId);
    const res = await fetch('/api/quotes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        branchId: veh?.branchId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل إنشاء عرض السعر');
      return;
    }
    toast.success(`تم إصدار عرض السعر ${json.quoteNumber}`);
    setOpen(false);
    setForm({ vehicleId: '', customerName: '', customerPhone: '', quotedPrice: '' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">عروض الأسعار</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إعداد ومتابعة عروض الأسعار للعملاء والبنوك قبل الحجز أو الفوترة
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          عرض سعر جديد
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>عروض الأسعار الصادرة ({quotes.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم العرض</TableHead>
                <TableHead>الفرع</TableHead>
                <TableHead>العميل</TableHead>
                <TableHead>المركبة</TableHead>
                <TableHead>الإجمالي شامل الضريبة</TableHead>
                <TableHead>صالح حتى</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-10 text-slate-400">
                    لا توجد عروض أسعار مسجلة.
                  </TableCell>
                </TableRow>
              ) : (
                quotes.map((q) => (
                  <TableRow key={q.id}>
                    <TableCell className="font-mono text-xs font-semibold tabular-nums">
                      {q.quoteNumber}
                    </TableCell>
                    <TableCell>{q.branch.nameAr}</TableCell>
                    <TableCell>
                      <div>{q.customerName}</div>
                      <div className="text-xs text-slate-400 tabular-nums">{q.customerPhone}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {q.vehicle.make} {q.vehicle.model} ({q.vehicle.vin})
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold">
                      {formatSAR(q.totalAmount)}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {formatDateAr(q.validUntil)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="in_transit">{q.status}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => setPrintQuote(q)}>
                          <Printer className="h-3.5 w-3.5" />
                          طباعة A4
                        </Button>
                        {q.customerPhone ? (
                          <a
                            href={buildWhatsAppLink(
                              q.customerPhone,
                              `مرحباً ${q.customerName}، مرفق تفاصيل عرض السعر رقم ${q.quoteNumber} لسيارة ${q.vehicle.make} ${q.vehicle.model} بمبلغ ${q.totalAmount} ر.س.`
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            واتساب
                          </a>
                        ) : null}
                      </div>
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
            <DialogTitle>إنشاء عرض سعر</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>المركبة *</Label>
              <SearchableCombobox
                value={form.vehicleId}
                onValueChange={(v) => setForm((f) => ({ ...f, vehicleId: v }))}
                options={mapVehicleOptions(vehicles)}
                placeholder="ابحث برقم الشاسيه (VIN) أو اسم السيارة..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>اسم العميل *</Label>
                <Input
                  required
                  value={form.customerName}
                  onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>رقم الجوال</Label>
                <Input
                  dir="ltr"
                  value={form.customerPhone}
                  onChange={(e) => setForm((f) => ({ ...f, customerPhone: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>السعر المعروض (قبل الضريبة 15%) *</Label>
              <Input
                required
                type="number"
                step="0.01"
                className="tabular-nums"
                value={form.quotedPrice}
                onChange={(e) => setForm((f) => ({ ...f, quotedPrice: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={!form.vehicleId}>
                إصدار العرض
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!printQuote} onOpenChange={(o) => !o && setPrintQuote(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader className="no-print">
            <DialogTitle>معاينة طباعة عرض السعر (A4 RTL)</DialogTitle>
          </DialogHeader>
          {printQuote && (
            <PrintA4Template
              title="عرض سعر مركبة"
              documentNumber={printQuote.quoteNumber}
              branchName={printQuote.branch.nameAr}
              date={`صالح حتى ${formatDateAr(printQuote.validUntil)}`}
              partyLabel="موجّه إلى العميل"
              partyName={printQuote.customerName}
              rows={[
                {
                  label: 'المركبة',
                  value: `${printQuote.vehicle.make} ${printQuote.vehicle.model} (${printQuote.vehicle.year})`,
                },
                { label: 'رقم الهيكل (VIN)', value: printQuote.vehicle.vin },
                { label: 'جوال العميل', value: printQuote.customerPhone || '—' },
                { label: 'الحالة', value: printQuote.status },
              ]}
              totalLabel="الإجمالي شامل الضريبة (15%)"
              totalValue={formatSAR(printQuote.totalAmount)}
              notes="عرض السعر خاضع لتوفر المركبة حتى تاريخ انتهاء الصلاحية."
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
