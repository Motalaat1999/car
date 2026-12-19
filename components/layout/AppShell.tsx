'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  Award,
  BadgeDollarSign,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Car,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  Plug,
  Receipt,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Store,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { cn, formatSAR } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Skeleton } from '@/components/ui/skeleton';

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Array<'SUPER_ADMIN' | 'BRANCH_MANAGER' | 'ACCOUNTANT' | 'SALES_REP'>;
}

interface NavGroup {
  key: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'groupMain',
    title: 'الرئيسية',
    items: [{ key: 'dashboard', label: 'لوحة التحكم', href: '/', icon: LayoutDashboard }],
  },
  {
    key: 'groupInventory',
    title: 'المخزون والعمليات',
    items: [
      { key: 'vehicles', label: 'السيارات VIN', href: '/vehicles', icon: Car },
      {
        key: 'purchases',
        label: 'المشتريات',
        href: '/purchases',
        icon: PackagePlus,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      { key: 'consignment', label: 'سيارات الأمانة', href: '/consignment', icon: ShoppingBag },
      { key: 'transfers', label: 'التحويلات بين الفروع', href: '/transfers', icon: ArrowLeftRight },
      { key: 'keys', label: 'تتبع المفاتيح والعرض', href: '/keys', icon: KeyRound },
      { key: 'purchaseOrders', label: 'أوامر الشراء', href: '/purchase-orders', icon: ClipboardList, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'landedCosts', label: 'التكلفة الواصلة', href: '/landed-costs', icon: Ship, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'parts', label: 'قطع الغيار والإكسسوارات', href: '/parts', icon: Package },
      { key: 'analytics', label: 'ذكاء المخزون الراكد', href: '/analytics', icon: BarChart3, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
    ],
  },
  {
    key: 'groupSales',
    title: 'المبيعات والعملاء',
    items: [
      { key: 'crm', label: 'العملاء المحتملون (CRM)', href: '/crm', icon: UserPlus },
      { key: 'salesReps', label: 'المناديب والأهداف', href: '/sales-reps', icon: Award },
      { key: 'tradeIns', label: 'الاستبدال (Trade-In)', href: '/trade-ins', icon: ArrowLeftRight },
      { key: 'showroom', label: 'المعرض الرقمي', href: '/showroom', icon: Store },
      { key: 'quotes', label: 'عروض الأسعار', href: '/quotes', icon: FileText },
      { key: 'deposits', label: 'سندات العربون', href: '/deposits', icon: Receipt },
      { key: 'bankApprovals', label: 'التعميدات البنكية', href: '/bank-approvals', icon: Landmark },
      { key: 'sales', label: 'الفواتير والمبيعات', href: '/sales', icon: BadgeDollarSign },
      { key: 'parties', label: 'الأطراف (العملاء والموردون)', href: '/parties', icon: Users },
    ],
  },
  {
    key: 'groupAccounting',
    title: 'المحاسبة والمالية',
    items: [
      {
        key: 'accounts',
        label: 'شجرة الحسابات',
        href: '/accounting/accounts',
        icon: BookOpen,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'journal',
        label: 'القيود اليومية',
        href: '/accounting/journal',
        icon: FileSpreadsheet,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'cash',
        label: 'الصناديق والبنوك',
        href: '/accounting/cash',
        icon: Wallet,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'reconciliation',
        label: 'المطابقة البنكية',
        href: '/accounting/reconciliation',
        icon: FileCheck2,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      { key: 'expenses', label: 'المصروفات التشغيلية', href: '/accounting/expenses', icon: Receipt, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'vouchers', label: 'السندات (قبض/صرف)', href: '/accounting/vouchers', icon: FileSpreadsheet, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'custodies', label: 'العُهد النقدية', href: '/accounting/custodies', icon: Wallet, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'fixedAssets', label: 'الأصول الثابتة', href: '/fixed-assets', icon: Building2, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'checks', label: 'الشيكات المؤجلة', href: '/checks', icon: Banknote, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'commissions', label: 'عمولات المناديب', href: '/accounting/commissions', icon: Award },
    ],
  },
  {
    key: 'groupHr',
    title: 'الموارد البشرية والحوكمة',
    items: [
      { key: 'hr', label: 'الموظفون والرواتب', href: '/hr', icon: Users, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'] },
      { key: 'approvals', label: 'الموافقات والحوكمة', href: '/approvals', icon: ShieldAlert, roles: ['SUPER_ADMIN', 'BRANCH_MANAGER'] },
      { key: 'roles', label: 'الأدوار المخصصة', href: '/admin/roles', icon: ShieldCheck, roles: ['SUPER_ADMIN'] },
      { key: 'security', label: 'الأمان و2FA والجلسات', href: '/admin/security', icon: Lock },
      { key: 'integrations', label: 'التكامل والزكاة والإقفال', href: '/admin/integrations', icon: Plug, roles: ['SUPER_ADMIN', 'ACCOUNTANT'] },
    ],
  },
  {
    key: 'groupTax',
    title: 'الزكاة والتقارير',
    items: [
      {
        key: 'zatca',
        label: 'مركز ZATCA',
        href: '/zatca',
        icon: ShieldCheck,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'vat',
        label: 'الإقرار الضريبي',
        href: '/vat',
        icon: FileCheck2,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'reports',
        label: 'القوائم المالية',
        href: '/reports',
        icon: BarChart3,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'specializedReports',
        label: 'التقارير التخصصية',
        href: '/reports/specialized',
        icon: BarChart3,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'],
      },
      {
        key: 'branches',
        label: 'إدارة الفروع والصلاحيات',
        href: '/admin/branches',
        icon: Building2,
        roles: ['SUPER_ADMIN', 'BRANCH_MANAGER'],
      },
    ],
  },
];

interface ZatcaUnitSummary {
  branchId: number;
  branchNameAr: string;
  status: string;
  stats: { pending: number; rejected: number; cleared: number };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    auth,
    loading,
    activeBranchId,
    setActiveBranchId,
    effectiveRole,
    locale,
    setLocale,
    t,
    logout,
    buildUrl,
  } = useErp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    vehicles: Array<{ id: number; vin: string; make: string; model: string; year: number; branch?: { nameAr: string } }>;
    customers: Array<{ id: number; name: string; phone: string | null }>;
    invoices: Array<{ id: number; invoiceNumber: string; totalAmount: string; customer?: { name: string } | null }>;
  }>({ vehicles: [], customers: [], invoices: [] });

  const [zatcaUnits, setZatcaUnits] = useState<ZatcaUnitSummary[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ id: number; type: string; title: string; message: string; link: string | null; isRead: boolean }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!auth) return;
    fetch(buildUrl('/api/zatca/units'))
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setZatcaUnits(data);
      })
      .catch(() => {});
    fetch(buildUrl('/api/notifications'), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { items: [], unreadCount: 0 }))
      .then((data) => {
        if (Array.isArray(data.items)) setNotifications(data.items);
        if (typeof data.unreadCount === 'number') setUnreadCount(data.unreadCount);
      })
      .catch(() => {});
  }, [auth, activeBranchId, buildUrl]);

  const markNotificationsRead = async (id?: number) => {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : { markAll: true }),
    });
    if (id) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } else {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
  };

  useEffect(() => {
    if (!searchOpen || !searchQuery.trim() || !auth) {
      return;
    }
    const timer = setTimeout(() => {
      fetch(buildUrl('/api/search', { q: searchQuery.trim() }))
        .then((r) => (r.ok ? r.json() : { vehicles: [], customers: [], invoices: [] }))
        .then(setSearchResults)
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen, auth, buildUrl]);

  const activeSearchResults =
    !searchOpen || !searchQuery.trim() || !auth
      ? { vehicles: [], customers: [], invoices: [] }
      : searchResults;

  if (pathname === '/login' || pathname.startsWith('/showroom')) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (!auth) {
    return null;
  }

  const totalZatcaPending = zatcaUnits.reduce(
    (sum, u) => sum + (u.stats?.pending ?? 0) + (u.stats?.rejected ?? 0),
    0
  );
  const allZatcaReady =
    zatcaUnits.length > 0 && zatcaUnits.every((u) => u.status === 'PRODUCTION_READY');

  const currentBranchObj = auth.branches.find(
    (b) => String(b.branchId) === activeBranchId
  );

  const linkHref = (href: string) => {
    return activeBranchId ? `${href}?branchId=${activeBranchId}` : href;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          'no-print fixed lg:sticky top-0 z-40 h-screen bg-white border-e border-slate-200/80 flex flex-col transition-all duration-200 shrink-0',
          collapsed ? 'w-[74px]' : 'w-64',
          mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        )}
      >
        <div className="h-16 px-4 border-b border-slate-100 flex items-center justify-between">
          {!collapsed && (
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm">
                A
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 leading-tight">AutoERP</div>
                <div className="text-[11px] text-slate-500">{t('subtitle', 'إدارة المعارض متعددة الفروع')}</div>
              </div>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex h-8 w-8"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          >
            {collapsed ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden h-8 w-8"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(effectiveRole)
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.key} className="space-y-1">
                {!collapsed && (
                  <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400">
                    {t(group.key, group.title)}
                  </div>
                )}
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const label = t(item.key, item.label);
                  const isActive =
                    item.href === '/'
                      ? pathname === '/'
                      : pathname === item.href ||
                        (item.href !== '/reports' && pathname.startsWith(item.href + '/'));
                  return (
                    <Link
                      key={item.href}
                      href={linkHref(item.href)}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? label : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        collapsed && 'justify-center px-2'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100">
          <div
            className={cn(
              'flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2.5',
              collapsed && 'justify-center'
            )}
          >
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">{auth.name}</div>
                <div className="text-[11px] text-slate-500 truncate">{effectiveRole}</div>
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-500 hover:text-rose-600 shrink-0"
              onClick={logout}
              title="تسجيل الخروج"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>

            {auth.isSuperAdmin ? (
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-slate-500 hidden sm:block" />
                <Select value={activeBranchId} onValueChange={setActiveBranchId}>
                  <SelectTrigger className="w-[210px] sm:w-[250px] bg-slate-50/80">
                    <SelectValue placeholder="اختر الفرع" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">كل الفروع — عرض مجمّع</SelectItem>
                    {auth.branches.map((b) => (
                      <SelectItem key={b.branchId} value={String(b.branchId)}>
                        {b.branchNameAr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <Badge variant="secondary" className="py-1.5 px-3 text-xs gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-600" />
                <span>{currentBranchObj?.branchNameAr || 'الفرع'}</span>
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              onClick={() => setSearchOpen(true)}
              className="w-44 sm:w-64 justify-between text-slate-500 font-normal bg-slate-50/60"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5" />
                <span className="text-xs">{t('searchHint', 'بحث برقم VIN، عميل، فاتورة...')}</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                Ctrl+K
              </kbd>
            </Button>

            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative"
                title="مركز الإشعارات"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -end-1 h-4 min-w-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center px-1">
                    {unreadCount}
                  </span>
                )}
              </Button>
              {notifOpen && (
                <div className="absolute end-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg z-50 p-3 space-y-2">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs font-bold text-slate-900">مركز الإشعارات ({unreadCount})</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markNotificationsRead()}
                        className="text-[11px] text-indigo-600 hover:underline"
                      >
                        تحديد الكل كمقروء
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">لا توجد تنبيهات حالية.</div>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        className={cn(
                          'rounded-lg p-2.5 text-xs border transition-colors',
                          n.isRead ? 'bg-slate-50 border-slate-100 text-slate-500' : 'bg-amber-50/70 border-amber-200 text-slate-900'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span>{n.title}</span>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => void markNotificationsRead(n.id)}
                              className="text-[10px] text-indigo-600 hover:underline"
                            >
                              مقروء
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed">{n.message}</p>
                        {n.link ? (
                          <Link
                            href={linkHref(n.link)}
                            onClick={() => setNotifOpen(false)}
                            className="inline-block mt-1 text-[11px] font-medium text-indigo-600 hover:underline"
                          >
                            عرض التفاصيل
                          </Link>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              className="gap-1.5 text-xs"
              title="تبديل اللغة / Switch Language"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale === 'ar' ? 'EN' : 'عربي'}</span>
            </Button>

            <Link href={linkHref('/zatca')}>
              <Badge
                variant={allZatcaReady ? 'available' : totalZatcaPending > 0 ? 'reserved' : 'secondary'}
                className="py-1.5 px-3 cursor-pointer hover:opacity-90"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {allZatcaReady ? 'ZATCA متصل' : 'ZATCA Sandbox'}
                </span>
                {totalZatcaPending > 0 && (
                  <span className="tabular-nums font-bold">({totalZatcaPending} معلقة)</span>
                )}
              </Badge>
            </Link>
          </div>
        </header>

        {(effectiveRole === 'SUPER_ADMIN' || effectiveRole === 'ACCOUNTANT') &&
          auth.totpEnabled === false &&
          pathname !== '/admin/security' && (
            <div className="no-print bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2 flex items-center justify-between gap-3 text-xs text-amber-900">
              <span>
                تنبيه أمني: المصادقة الثنائية (2FA) غير مفعّلة لحسابك ({effectiveRole}). يُوصى بتفعيلها لحماية العمليات المالية.
              </span>
              <Link
                href={linkHref('/admin/security')}
                className="font-semibold underline hover:text-amber-700 shrink-0"
              >
                تفعيل 2FA الآن
              </Link>
            </div>
          )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput
          placeholder="ابحث برقم الهيكل VIN، رقم اللوحة، اسم العميل، أو رقم الفاتورة..."
          value={searchQuery}
          onValueChange={setSearchQuery}
        />
        <CommandList>
          {activeSearchResults.vehicles.length === 0 &&
          activeSearchResults.customers.length === 0 &&
          activeSearchResults.invoices.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {searchQuery.trim() ? 'لا توجد نتائج مطابقة في نطاق صلاحياتك.' : 'ابدأ الكتابة للبحث الفوري...'}
            </div>
          ) : null}

          {activeSearchResults.vehicles.length > 0 && (
            <CommandGroup heading="السيارات (VIN)">
              {activeSearchResults.vehicles.map((v) => (
                <CommandItem
                  key={`v-${v.id}`}
                  onSelect={() => {
                    setSearchOpen(false);
                    router.push(linkHref(`/vehicles/${v.id}`));
                  }}
                >
                  <div>
                    <div className="font-medium">
                      {v.make} {v.model} ({v.year})
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">{v.vin}</div>
                  </div>
                  <Badge variant="secondary">{v.branch?.nameAr}</Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {activeSearchResults.invoices.length > 0 && (
            <CommandGroup heading="الفواتير">
              {activeSearchResults.invoices.map((inv) => (
                <CommandItem
                  key={`i-${inv.id}`}
                  onSelect={() => {
                    setSearchOpen(false);
                    router.push(linkHref('/sales'));
                  }}
                >
                  <div>
                    <div className="font-medium tabular-nums">{inv.invoiceNumber}</div>
                    <div className="text-xs text-slate-500">{inv.customer?.name || 'عميل نقدي'}</div>
                  </div>
                  <span className="text-xs font-semibold tabular-nums">
                    {formatSAR(inv.totalAmount)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {activeSearchResults.customers.length > 0 && (
            <CommandGroup heading="الأطراف والعملاء">
              {activeSearchResults.customers.map((c) => (
                <CommandItem
                  key={`c-${c.id}`}
                  onSelect={() => {
                    setSearchOpen(false);
                    router.push(linkHref('/parties'));
                  }}
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{c.phone || '—'}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </div>
  );
}
