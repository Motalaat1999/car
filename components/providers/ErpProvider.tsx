'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { UserRole } from '@/lib/auth';

export interface BranchInfo {
  branchId: number;
  branchCode: string;
  branchNameAr: string;
  branchNameEn: string;
  isMain: boolean;
  role: UserRole;
}

export interface AuthState {
  userId: number;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  highestRole: UserRole;
  allowedBranchIds: number[];
  branches: BranchInfo[];
}

interface ErpContextValue {
  auth: AuthState | null;
  loading: boolean;
  activeBranchId: string; // 'ALL' or numeric string
  setActiveBranchId: (branchId: string) => void;
  effectiveRole: UserRole;
  isSalesRep: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  buildUrl: (path: string, extraParams?: Record<string, string>) => string;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.status === 401) {
        setAuth(null);
        if (pathname !== '/login') {
          router.replace('/login');
        }
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as AuthState;
        setAuth(data);
      }
    } catch {
      setAuth(null);
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          setAuth(null);
          if (pathname !== '/login') {
            router.replace('/login');
          }
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as AuthState;
          if (!cancelled) setAuth(data);
        }
      })
      .catch(() => {
        if (!cancelled) setAuth(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  const urlBranch = searchParams.get('branchId');
  let activeBranchId = 'ALL';
  if (auth) {
    if (urlBranch) {
      if (urlBranch === 'ALL' && auth.isSuperAdmin) {
        activeBranchId = 'ALL';
      } else {
        const match = auth.branches.find((b) => String(b.branchId) === urlBranch);
        if (match) activeBranchId = String(match.branchId);
        else activeBranchId = auth.isSuperAdmin ? 'ALL' : String(auth.branches[0]?.branchId ?? '');
      }
    } else {
      activeBranchId = auth.isSuperAdmin ? 'ALL' : String(auth.branches[0]?.branchId ?? '');
    }
  }

  const setActiveBranchId = useCallback(
    (nextBranchId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('branchId', nextBranchId);
      router.replace(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  const effectiveRole: UserRole = React.useMemo(() => {
    if (!auth) return 'SALES_REP';
    if (auth.isSuperAdmin) return 'SUPER_ADMIN';
    if (activeBranchId !== 'ALL') {
      const b = auth.branches.find((x) => String(x.branchId) === activeBranchId);
      if (b) return b.role;
    }
    return auth.highestRole;
  }, [auth, activeBranchId]);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAuth(null);
    router.replace('/login');
  }, [router]);

  const buildUrl = useCallback(
    (path: string, extraParams?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (activeBranchId) params.set('branchId', activeBranchId);
      if (extraParams) {
        Object.entries(extraParams).forEach(([k, v]) => {
          if (v !== undefined && v !== '') params.set(k, v);
        });
      }
      const qs = params.toString();
      return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
    },
    [activeBranchId]
  );

  return (
    <ErpContext.Provider
      value={{
        auth,
        loading,
        activeBranchId,
        setActiveBranchId,
        effectiveRole,
        isSalesRep: effectiveRole === 'SALES_REP',
        refreshAuth,
        logout,
        buildUrl,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
