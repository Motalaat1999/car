'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { BrandLogo, type CarBrandInfo } from './BrandLogo';
import { SearchableCombobox, type ComboboxOption } from './SearchableCombobox';

interface BrandSelectProps {
  brandId: string;
  make: string;
  onChange: (next: { brandId: string; make: string }) => void;
}

const CUSTOM_OPTION = '__CUSTOM__';

export function BrandSelect({ brandId, make, onChange }: BrandSelectProps) {
  const [brands, setBrands] = useState<CarBrandInfo[]>([]);
  const [customMode, setCustomMode] = useState(false);
  const [addingBrand, setAddingBrand] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);
  const [newBrand, setNewBrand] = useState({
    nameAr: '',
    nameEn: '',
    country: '',
    accentHex: '#0f172a',
  });

  const loadBrands = useCallback(async () => {
    try {
      const res = await fetch('/api/brands', { cache: 'no-store' });
      if (res.ok) {
        setBrands(await res.json());
      }
    } catch {
      // ignore transient load failure
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadBrands();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadBrands]);

  const brandOptions: ComboboxOption[] = useMemo(
    () =>
      brands.map((b) => ({
        value: String(b.id),
        label: b.nameAr,
        sublabel: b.country ? `${b.nameEn} • ${b.country}` : b.nameEn,
        keywords: [b.nameAr, b.nameEn, b.slug, b.country].filter(Boolean).join(' '),
        icon: <BrandLogo brand={b} size="xs" />,
      })),
    [brands]
  );

  const selectValue = customMode ? CUSTOM_OPTION : brandId;

  const handleSelectChange = (val: string) => {
    if (val === CUSTOM_OPTION) {
      setCustomMode(true);
      onChange({ brandId: '', make: '' });
      return;
    }
    setCustomMode(false);
    const chosen = brands.find((b) => String(b.id) === val);
    onChange({
      brandId: val,
      make: chosen ? chosen.nameAr : '',
    });
  };

  const handleCreateBrand = async () => {
    if (!newBrand.nameAr.trim() || !newBrand.nameEn.trim()) {
      toast.error('يرجى إدخال اسم الماركة بالعربية والإنجليزية.');
      return;
    }
    setSavingBrand(true);
    try {
      const res = await fetch('/api/brands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBrand),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'تعذر إضافة الماركة');
        return;
      }
      toast.success(`تمت إضافة ماركة ${json.nameAr} إلى قاعدة البيانات`);
      setBrands((prev) => [...prev, json]);
      setCustomMode(false);
      setAddingBrand(false);
      setNewBrand({ nameAr: '', nameEn: '', country: '', accentHex: '#0f172a' });
      onChange({ brandId: String(json.id), make: json.nameAr });
    } catch {
      toast.error('تعذر الاتصال بالخادم');
    } finally {
      setSavingBrand(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>الماركة (الشركة المصنعة) *</Label>
        <button
          type="button"
          onClick={() => setAddingBrand((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          {addingBrand ? 'إغلاق' : 'إضافة ماركة جديدة'}
        </button>
      </div>

      <SearchableCombobox
        value={selectValue}
        onValueChange={handleSelectChange}
        options={brandOptions}
        placeholder="ابحث باسم الماركة بالعربي أو الإنجليزي (مثال: تويوتا، Toyota)..."
        emptyText="لم يتم العثور على ماركة مطابقة."
        actionOption={{
          value: CUSTOM_OPTION,
          label: 'ماركة أخرى (إدخال يدوي)',
          sublabel: 'كتابة اسم الشركة يدوياً دون إضافتها للقائمة',
        }}
      />

      {customMode && (
        <Input
          required
          placeholder="اكتب اسم الشركة المصنعة يدوياً..."
          value={make}
          onChange={(e) => onChange({ brandId: '', make: e.target.value })}
        />
      )}

      {addingBrand && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800">
            إضافة ماركة جديدة لقاعدة البيانات
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              placeholder="الاسم بالعربية (مثال: بيجو)"
              value={newBrand.nameAr}
              onChange={(e) => setNewBrand((p) => ({ ...p, nameAr: e.target.value }))}
            />
            <Input
              dir="ltr"
              placeholder="English Name (Peugeot)"
              value={newBrand.nameEn}
              onChange={(e) => setNewBrand((p) => ({ ...p, nameEn: e.target.value }))}
            />
            <Input
              placeholder="بلد المنشأ (اختياري)"
              value={newBrand.country}
              onChange={(e) => setNewBrand((p) => ({ ...p, country: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddingBrand(false)}
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingBrand}
              onClick={handleCreateBrand}
            >
              {savingBrand ? 'جاري الحفظ...' : 'حفظ الماركة'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
