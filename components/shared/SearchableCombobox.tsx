'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandLogo, type CarBrandInfo } from './BrandLogo';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  keywords?: string;
  icon?: React.ReactNode;
}

interface SearchableComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  emptyText?: string;
  actionOption?: ComboboxOption;
  maxResults?: number;
  disabled?: boolean;
  className?: string;
}

export function SearchableCombobox({
  value,
  onValueChange,
  options,
  placeholder = 'ابحث بالاسم أو الرقم...',
  emptyText = 'لا توجد نتائج مطابقة للبحث.',
  actionOption,
  maxResults = 30,
  disabled = false,
  className,
}: SearchableComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedOption = useMemo(() => {
    if (actionOption && value === actionOption.value) return actionOption;
    return options.find((opt) => opt.value === value) || null;
  }, [actionOption, options, value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options.slice(0, maxResults);
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const matches: ComboboxOption[] = [];
    for (const opt of options) {
      const haystack = [opt.label, opt.sublabel, opt.badge, opt.keywords, opt.value]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (tokens.every((t) => haystack.includes(t))) {
        matches.push(opt);
        if (matches.length >= maxResults) break;
      }
    }
    return matches;
  }, [options, query, maxResults]);

  const displayedItems = useMemo(() => {
    if (!actionOption) return filtered;
    return [actionOption, ...filtered];
  }, [actionOption, filtered]);

  const handleSelect = (opt: ComboboxOption) => {
    onValueChange(opt.value);
    setQuery('');
    setOpen(false);
  };

  const handleClear = () => {
    onValueChange('');
    setQuery('');
    setOpen(true);
    setHighlightedIndex(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((idx) =>
        displayedItems.length > 0 ? (idx + 1) % displayedItems.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((idx) =>
        displayedItems.length > 0
          ? (idx - 1 + displayedItems.length) % displayedItems.length
          : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = displayedItems[highlightedIndex];
      if (target) handleSelect(target);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {selectedOption && !open ? (
        <div
          className={cn(
            'flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm shadow-xs',
            disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-slate-300'
          )}
          onClick={() => {
            if (disabled) return;
            setOpen(true);
            setHighlightedIndex(0);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {selectedOption.icon}
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-900 truncate">{selectedOption.label}</div>
              {selectedOption.sublabel && (
                <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                  {selectedOption.sublabel}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {selectedOption.badge && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                {selectedOption.badge}
              </span>
            )}
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                title="تغيير الاختيار"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute start-3 top-2.5 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            disabled={disabled}
            placeholder={placeholder}
            value={query}
            onFocus={() => {
              setOpen(true);
              setHighlightedIndex(0);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setHighlightedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            className="flex h-9 w-full rounded-lg border border-slate-200 bg-white ps-9 pe-8 py-1.5 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:cursor-not-allowed disabled:opacity-50"
          />
          {(query || selectedOption) && (
            <button
              type="button"
              onClick={() => {
                if (query) {
                  setQuery('');
                  inputRef.current?.focus();
                } else {
                  setOpen(false);
                }
              }}
              className="absolute end-2 top-2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              title="مسح البحث"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {open && !disabled && (
        <div className="absolute z-50 top-full mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="max-h-64 overflow-y-auto p-1">
            {displayedItems.length === 0 ? (
              <div className="py-5 px-3 text-center text-xs text-slate-400">{emptyText}</div>
            ) : (
              displayedItems.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition-colors cursor-pointer',
                      isHighlighted ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50',
                      isSelected && 'bg-slate-50 font-medium'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {opt.icon}
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{opt.label}</div>
                        {opt.sublabel && (
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {options.length > maxResults && filtered.length >= maxResults && (
            <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-400 text-center">
              يظهر أول {maxResults} نتيجة من أصل {options.length} — اكتب للبحث بدقة
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface VehicleOptionInput {
  id: number;
  vin: string;
  plateNumber?: string | null;
  make: string;
  model: string;
  year?: number;
  brand?: Partial<CarBrandInfo> | null;
  branch?: { nameAr: string } | null;
}

export function mapVehicleOptions(vehicles: VehicleOptionInput[]): ComboboxOption[] {
  return vehicles.map((v) => ({
    value: String(v.id),
    label: `${v.make} ${v.model}${v.year ? ` (${v.year})` : ''}`,
    sublabel: v.plateNumber ? `${v.vin} • ${v.plateNumber}` : v.vin,
    badge: v.branch?.nameAr,
    keywords: [v.vin, v.plateNumber, v.make, v.model, v.year, v.brand?.nameEn, v.branch?.nameAr]
      .filter(Boolean)
      .join(' '),
    icon: <BrandLogo brand={v.brand} make={v.make} size="xs" />,
  }));
}

export interface CustomerOptionInput {
  id: number;
  name: string;
  customerType?: string | null;
  phone?: string | null;
  taxId?: string | null;
  nationalId?: string | null;
}

export function mapCustomerOptions(customers: CustomerOptionInput[]): ComboboxOption[] {
  return customers.map((c) => {
    const details = [c.phone, c.taxId ? `ضريبي: ${c.taxId}` : null, c.nationalId]
      .filter(Boolean)
      .join(' • ');
    return {
      value: String(c.id),
      label: c.name,
      sublabel: details || undefined,
      badge: c.customerType || undefined,
      keywords: [c.name, c.phone, c.taxId, c.nationalId, c.customerType].filter(Boolean).join(' '),
    };
  });
}

export interface AccountOptionInput {
  code: string;
  nameAr: string;
}

export function mapAccountOptions(accounts: AccountOptionInput[]): ComboboxOption[] {
  return accounts.map((a) => ({
    value: a.code,
    label: `${a.code} — ${a.nameAr}`,
    keywords: `${a.code} ${a.nameAr}`,
  }));
}
