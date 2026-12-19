'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Camera, Copy, ExternalLink, Plus, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Badge, VehicleStatusBadge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { BrandLogo, type CarBrandInfo } from '@/components/shared/BrandLogo';
import { BrandSelect } from '@/components/shared/BrandSelect';
import { VinScannerDialog } from '@/components/vehicles/VinScannerDialog';
import { formatSAR } from '@/lib/utils';

interface VehicleRow {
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
  branch: { id: number; code: string; nameAr: string };
}

export default function VehiclesInventoryPage() {
  const { auth, activeBranchId, isSalesRep, buildUrl } = useErp();
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [conditionFilter, setConditionFilter] = useState('ALL');
  const [globalFilter, setGlobalFilter] = useState('');

  const [openAdd, setOpenAdd] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [decodingVin, setDecodingVin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    branchId: '',
    brandId: '',
    vin: '',
    plateNumber: '',
    make: '',
    model: '',
    year: String(new Date().getFullYear()),
    color: 'أبيض',
    condition: 'NEW',
    ownershipType: 'OWNED',
    mileage: '0',
    originalPurchasePrice: '',
    suggestedSalePrice: '',
    paymentMethod: 'CREDIT',
    vatScheme: 'STANDARD',
  });

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(buildUrl('/api/vehicles'), { cache: 'no-store' });
      if (res.ok) setVehicles(await res.json());
    } finally {
      setLoading(false);
    }
  }, [buildUrl]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles, activeBranchId]);

  useEffect(() => {
    if (activeBranchId && activeBranchId !== 'ALL') {
      setForm((f) => ({ ...f, branchId: activeBranchId }));
    } else if (auth?.branches[0]) {
      setForm((f) => ({ ...f, branchId: String(auth.branches[0].branchId) }));
    }
  }, [activeBranchId, auth]);

  const handleDecodeVin = async (overrideVin?: string) => {
    const targetVin = (overrideVin ?? form.vin).trim().toUpperCase();
    if (targetVin.length !== 17) {
      toast.error('يرجى إدخال رقم VIN مكون من 17 خانة لفك التشفير.');
      return;
    }
    setDecodingVin(true);
    try {
      const res = await fetch(`/api/vehicles/decode-vin?vin=${encodeURIComponent(targetVin)}`);
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || 'تعذر فك تشفير VIN');
        return;
      }
      setForm((f) => ({
        ...f,
        vin: targetVin,
        make: d.make || f.make,
        model: d.model || f.model,
        year: d.year || f.year,
      }));
      toast.success('تم استيراد بيانات المركبة من NHTSA بنجاح');
    } catch {
      toast.error('تعذر الاتصال بخدمة فك التشفير');
    } finally {
      setDecodingVin(false);
    }
  };

  const filteredData = useMemo(() => {
    return vehicles.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (conditionFilter !== 'ALL' && v.condition !== conditionFilter) return false;
      if (globalFilter.trim()) {
        const q = globalFilter.trim().toLowerCase();
        const hay = `${v.vin} ${v.plateNumber || ''} ${v.make} ${v.model} ${v.branch.nameAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vehicles, statusFilter, conditionFilter, globalFilter]);

  const copyVin = (vin: string) => {
    navigator.clipboard?.writeText(vin);
    toast.success(`تم نسخ رقم الهيكل: ${vin}`);
  };

  const columns = useMemo<ColumnDef<VehicleRow>[]>(() => {
    const base: ColumnDef<VehicleRow>[] = [
      {
        accessorKey: 'vin',
        header: 'رقم الهيكل (VIN)',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs tabular-nums font-semibold text-slate-900">
              {row.original.vin}
            </span>
            <button
              type="button"
              onClick={() => copyVin(row.original.vin)}
              className="text-slate-400 hover:text-slate-800 p-1 rounded cursor-pointer"
              title="نسخ VIN"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        ),
      },
      {
        accessorKey: 'make',
        header: 'المركبة',
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <BrandLogo brand={row.original.brand} make={row.original.make} size="sm" />
            <div>
              <div className="font-semibold text-slate-900">
                {row.original.make} {row.original.model}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {row.original.year} • {row.original.color}
                {row.original.plateNumber ? ` • ${row.original.plateNumber}` : ''}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'branch.nameAr',
        header: 'الفرع الحالي',
        cell: ({ row }) => <Badge variant="secondary">{row.original.branch.nameAr}</Badge>,
      },
      {
        accessorKey: 'condition',
        header: 'التصنيف',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary">{row.original.condition === 'NEW' ? 'جديد' : 'مستعمل'}</Badge>
            {row.original.ownershipType === 'CONSIGNMENT' && (
              <Badge variant="reserved">أمانة</Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'الحالة',
        cell: ({ row }) => <VehicleStatusBadge status={row.original.status} />,
      },
    ];

    if (!isSalesRep) {
      base.push({
        id: 'bookCost',
        header: 'التكلفة الدفترية',
        cell: ({ row }) => {
          const orig = parseFloat(row.original.originalPurchasePrice || '0');
          const cap = parseFloat(row.original.capitalizedExpenses || '0');
          return (
            <span className="tabular-nums font-medium text-slate-900">
              {formatSAR(orig + cap)}
            </span>
          );
        },
      });
    }

    base.push({
      accessorKey: 'suggestedSalePrice',
      header: 'السعر المقترح',
      cell: ({ row }) => (
        <span className="tabular-nums text-slate-700">
          {row.original.suggestedSalePrice ? formatSAR(row.original.suggestedSalePrice) : '—'}
        </span>
      ),
    });

    base.push({
      id: 'actions',
      header: 'ملف السيارة',
      cell: ({ row }) => (
        <Button asChild variant="outline" size="sm">
          <Link href={buildUrl(`/vehicles/${row.original.id}`)}>
            <span>فتح الملف</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </Button>
      ),
    });

    return base;
  }, [isSalesRep, buildUrl]);

  const table = useReactTable({
    data: filteredData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 12 } },
  });

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.make.trim()) {
      toast.error('يرجى اختيار الماركة أو إدخال اسم الشركة المصنعة');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          branchId: parseInt(form.branchId, 10),
          brandId: form.brandId ? parseInt(form.brandId, 10) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'تعذر إضافة السيارة');
        return;
      }
      toast.success('تم إدخال السيارة للمخزون وترحيل القيد المحاسبي بنجاح');
      setOpenAdd(false);
      setForm((f) => ({
        ...f,
        brandId: '',
        vin: '',
        plateNumber: '',
        make: '',
        model: '',
        originalPurchasePrice: '',
        suggestedSalePrice: '',
      }));
      loadVehicles();
    } catch {
      toast.error('حدث خطأ في الاتصال');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">مخزون السيارات (VIN Inventory)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            تتبع كل مركبة برقم الهيكل مع ترحيل تلقائي للمشتريات وعزل بيانات التكلفة عن المناديب
          </p>
        </div>

        {!isSalesRep && (
          <Dialog open={openAdd} onOpenChange={setOpenAdd}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4" />
                شراء وإضافة سيارة للمخزون
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>شراء وإدخال مركبة جديدة للمخزون</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleAddVehicle} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>الفرع المستلم *</Label>
                    <Select
                      value={form.branchId}
                      onValueChange={(v) => setForm((f) => ({ ...f, branchId: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="اختر الفرع" />
                      </SelectTrigger>
                      <SelectContent>
                        {auth?.branches.map((b) => (
                          <SelectItem key={b.branchId} value={String(b.branchId)}>
                            {b.branchNameAr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>رقم الهيكل (VIN) *</Label>
                    <div className="flex gap-1.5">
                      <Input
                        required
                        dir="ltr"
                        className="font-mono uppercase"
                        value={form.vin}
                        onChange={(e) => setForm((f) => ({ ...f, vin: e.target.value }))}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        title="مسح VIN بالكاميرا"
                        onClick={() => setScannerOpen(true)}
                      >
                        <Camera className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={decodingVin || form.vin.trim().length < 17}
                        onClick={() => void handleDecodeVin()}
                        title="استيراد الماركة والموديل والسنة تلقائياً عبر NHTSA"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {decodingVin ? '...' : 'فك VIN'}
                      </Button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <BrandSelect
                      brandId={form.brandId}
                      make={form.make}
                      onChange={({ brandId, make }) => setForm((f) => ({ ...f, brandId, make }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>الموديل *</Label>
                    <Input
                      required
                      placeholder="كامري GLE..."
                      value={form.model}
                      onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>سنة الصنع *</Label>
                    <Input
                      required
                      type="number"
                      className="tabular-nums"
                      value={form.year}
                      onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>رقم اللوحة</Label>
                    <Input
                      value={form.plateNumber}
                      onChange={(e) => setForm((f) => ({ ...f, plateNumber: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>حالة المركبة</Label>
                    <Select
                      value={form.condition}
                      onValueChange={(v) => setForm((f) => ({ ...f, condition: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NEW">جديد</SelectItem>
                        <SelectItem value="USED">مستعمل</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>نوع الملكية</Label>
                    <Select
                      value={form.ownershipType}
                      onValueChange={(v) => setForm((f) => ({ ...f, ownershipType: v }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="OWNED">مملوكة للمعرض</SelectItem>
                        <SelectItem value="CONSIGNMENT">سيارة أمانة (بالعمولة)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.ownershipType === 'OWNED' && (
                    <>
                      <div className="space-y-1">
                        <Label>سعر الشراء الأصلي (بدون الضريبة) *</Label>
                        <Input
                          required
                          type="number"
                          step="0.01"
                          className="tabular-nums"
                          value={form.originalPurchasePrice}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, originalPurchasePrice: e.target.value }))
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>طريقة السداد للمورد</Label>
                        <Select
                          value={form.paymentMethod}
                          onValueChange={(v) => setForm((f) => ({ ...f, paymentMethod: v }))}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CREDIT">ذمم موردين (آجل)</SelectItem>
                            <SelectItem value="BANK_TRANSFER">تحويل بنكي</SelectItem>
                            <SelectItem value="CASH">نقداً</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}
                  <div className="space-y-1">
                    <Label>سعر البيع المقترح</Label>
                    <Input
                      type="number"
                      step="0.01"
                      className="tabular-nums"
                      value={form.suggestedSalePrice}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, suggestedSalePrice: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>اللون</Label>
                    <Input
                      value={form.color}
                      onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
                    إلغاء
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? 'جاري الحفظ والترحيل...' : 'حفظ وإدخال للمخزون'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="h-4 w-4 text-slate-400 absolute start-3 top-2.5" />
              <Input
                className="ps-9"
                placeholder="بحث برقم VIN، اللوحة، الماركة أو الموديل..."
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="الحالة" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">جميع الحالات</SelectItem>
                <SelectItem value="AVAILABLE">متاحة للبيع</SelectItem>
                <SelectItem value="RESERVED">محجوزة بعربون</SelectItem>
                <SelectItem value="IN_TRANSIT">في الطريق (ترانزيت)</SelectItem>
                <SelectItem value="MAINTENANCE">تحت الصيانة</SelectItem>
                <SelectItem value="SOLD">مباعة</SelectItem>
              </SelectContent>
            </Select>

            <Select value={conditionFilter} onValueChange={setConditionFilter}>
              <SelectTrigger>
                <SelectValue placeholder="النوع" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">جديد + مستعمل</SelectItem>
                <SelectItem value="NEW">جديد فقط</SelectItem>
                <SelectItem value="USED">مستعمل فقط</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2 flex-row items-center justify-between">
          <CardTitle className="text-sm">قائمة المركبات ({filteredData.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredData.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              لا توجد سيارات مطابقة لمعايير البحث الحالية.
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((hg) => (
                    <TableRow key={hg.id}>
                      {hg.headers.map((header) => (
                        <TableHead key={header.id}>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
                <span className="tabular-nums">
                  صفحة {table.getState().pagination.pageIndex + 1} من {table.getPageCount()}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => table.previousPage()}
                    disabled={!table.getCanPreviousPage()}
                  >
                    السابق
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => table.nextPage()}
                    disabled={!table.getCanNextPage()}
                  >
                    التالي
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <VinScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onDetected={(vin) => {
          setForm((f) => ({ ...f, vin }));
          if (vin.length === 17) void handleDecodeVin(vin);
        }}
      />
    </div>
  );
}
