import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { prisma } from './prisma';
import { verifySessionToken } from './crypto';
import { logger } from './logger';

const AUTH_CACHE_TTL_MS = 30_000;
const globalAuthCache = globalThis as unknown as {
  autoerpAuthCache?: Map<number, { ctx: AuthContext; expiresAt: number }>;
};

function getAuthCache(): Map<number, { ctx: AuthContext; expiresAt: number }> {
  if (!globalAuthCache.autoerpAuthCache) {
    globalAuthCache.autoerpAuthCache = new Map();
  }
  return globalAuthCache.autoerpAuthCache;
}

export function invalidateAuthCache(userId?: number): void {
  const cache = getAuthCache();
  if (userId !== undefined) {
    cache.delete(userId);
  } else {
    cache.clear();
  }
}

export const SESSION_COOKIE_NAME = 'autoerp_session';

export type UserRole = 'SUPER_ADMIN' | 'BRANCH_MANAGER' | 'ACCOUNTANT' | 'SALES_REP';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface BranchAccessInfo {
  branchId: number;
  branchCode: string;
  branchNameAr: string;
  branchNameEn: string;
  isMain: boolean;
  role: UserRole;
}

export interface AuthContext {
  userId: number;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  highestRole: UserRole;
  allowedBranchIds: number[];
  branches: BranchAccessInfo[];
  organizationId: number | null;
  customPermissions: string[];
  totpEnabled?: boolean;
  jti?: string;
}

export interface BranchScopeContext extends AuthContext {
  activeBranchId: number | 'ALL';
  branchFilterIds: number[];
  effectiveRole: UserRole;
  ipAddress: string | null;
}

const ROLE_PRIORITY: Record<UserRole, number> = {
  SUPER_ADMIN: 4,
  BRANCH_MANAGER: 3,
  ACCOUNTANT: 2,
  SALES_REP: 1,
};

function getHighestRole(roles: UserRole[]): UserRole {
  return roles.reduce<UserRole>((best, r) => {
    return (ROLE_PRIORITY[r] ?? 0) > (ROLE_PRIORITY[best] ?? 0) ? r : best;
  }, 'SALES_REP');
}

export function extractClientIp(request?: NextRequest | Request): string | null {
  if (!request) return null;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || null;
}

export async function getAuthContext(request?: NextRequest | Request): Promise<AuthContext> {
  let token: string | undefined;

  // Check Bearer token first if provided in API call
  if (request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  }

  // Check HTTP-only cookie
  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token) {
    throw new HttpError(401, 'غير مصرح: يرجى تسجيل الدخول أولاً.');
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    throw new HttpError(401, 'انتهت صلاحية الجلسة أو الرمز غير صالح.');
  }

  // Verify jti against UserSession if present (supports instant Revoke All)
  if (payload.jti) {
    const activeSession = await prisma.userSession.findUnique({
      where: { jti: payload.jti },
      select: { revokedAt: true, expiresAt: true },
    });
    if (!activeSession || activeSession.revokedAt || activeSession.expiresAt <= new Date()) {
      throw new HttpError(401, 'تم إنهاء هذه الجلسة. يرجى تسجيل الدخول مجدداً.');
    }
  }

  const cache = getAuthCache();
  const cached = cache.get(payload.userId);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.ctx, ...(payload.jti ? { jti: payload.jti } : {}) };
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: {
      customRole: { select: { permissionsJson: true } },
      branchAccesses: {
        include: {
          branch: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new HttpError(401, 'الحساب غير موجود أو موقوف.');
  }

  const accesses = user.branchAccesses.filter((a) => a.branch.isActive);
  if (accesses.length === 0) {
    throw new HttpError(403, 'لا توجد صلاحيات فروع مفعلة لهذا المستخدم.');
  }

  const isSuperAdmin = accesses.some((a) => a.role === 'SUPER_ADMIN');

  let branches: BranchAccessInfo[];
  if (isSuperAdmin) {
    // SUPER_ADMIN automatically has access to all active branches (scoped to organization if assigned)
    const allActiveBranches = await prisma.branch.findMany({
      where: {
        isActive: true,
        ...(user.organizationId ? { organizationId: user.organizationId } : {}),
      },
      orderBy: [{ isMain: 'desc' }, { id: 'asc' }],
    });
    branches = allActiveBranches.map((b) => ({
      branchId: b.id,
      branchCode: b.code,
      branchNameAr: b.nameAr,
      branchNameEn: b.nameEn,
      isMain: b.isMain,
      role: 'SUPER_ADMIN',
    }));
  } else {
    branches = accesses.map((a) => ({
      branchId: a.branch.id,
      branchCode: a.branch.code,
      branchNameAr: a.branch.nameAr,
      branchNameEn: a.branch.nameEn,
      isMain: a.branch.isMain,
      role: a.role as UserRole,
    }));
  }

  const highestRole = getHighestRole(branches.map((b) => b.role));

  let customPermissions: string[] = [];
  if (user.customRole?.permissionsJson) {
    try {
      const parsed = JSON.parse(user.customRole.permissionsJson);
      if (Array.isArray(parsed)) {
        customPermissions = parsed.map((p) => String(p));
      }
    } catch {
      customPermissions = [];
    }
  }

  const ctx: AuthContext = {
    userId: user.id,
    name: user.name,
    email: user.email,
    isSuperAdmin,
    highestRole,
    allowedBranchIds: branches.map((b) => b.branchId),
    branches,
    organizationId: user.organizationId ?? null,
    customPermissions,
    totpEnabled: Boolean(user.totpEnabled),
    ...(payload.jti ? { jti: payload.jti } : {}),
  };

  cache.set(user.id, { ctx, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
  return ctx;
}

/**
 * Extracts activeBranchId from query/header, verifies branch authorization,
 * and rejects unauthorized branch access with 403 Forbidden.
 */
export async function resolveBranchScope(
  request: NextRequest,
  options?: { requireSingleBranch?: boolean; explicitBranchId?: number | string | null }
): Promise<BranchScopeContext> {
  const auth = await getAuthContext(request);
  const rawBranch =
    options?.explicitBranchId !== undefined && options?.explicitBranchId !== null
      ? String(options.explicitBranchId)
      : request.nextUrl.searchParams.get('branchId') ??
        request.headers.get('x-branch-id') ??
        null;

  let activeBranchId: number | 'ALL';
  let branchFilterIds: number[];
  let effectiveRole: UserRole;

  if (!rawBranch || rawBranch.trim() === '') {
    if (auth.isSuperAdmin && !options?.requireSingleBranch) {
      activeBranchId = 'ALL';
      branchFilterIds = auth.allowedBranchIds;
      effectiveRole = 'SUPER_ADMIN';
    } else {
      const defaultBranch = auth.branches.find((b) => b.isMain) ?? auth.branches[0];
      activeBranchId = defaultBranch.branchId;
      branchFilterIds = [defaultBranch.branchId];
      effectiveRole = defaultBranch.role;
    }
  } else if (rawBranch.toUpperCase() === 'ALL') {
    if (!auth.isSuperAdmin) {
      throw new HttpError(403, 'غير مصرح: عرض جميع الفروع متاح للمدير العام (SUPER_ADMIN) فقط.');
    }
    if (options?.requireSingleBranch) {
      throw new HttpError(400, 'يجب تحديد فرع واحد لتنفيذ هذه العملية.');
    }
    activeBranchId = 'ALL';
    branchFilterIds = auth.allowedBranchIds;
    effectiveRole = 'SUPER_ADMIN';
  } else {
    const parsedId = parseInt(rawBranch, 10);
    if (Number.isNaN(parsedId)) {
      throw new HttpError(400, 'معرف الفرع غير صالح.');
    }
    const access = auth.branches.find((b) => b.branchId === parsedId);
    if (!access) {
      throw new HttpError(403, `غير مصرح: لا تملك صلاحية الوصول للفرع رقم (${parsedId}).`);
    }
    activeBranchId = parsedId;
    branchFilterIds = [parsedId];
    effectiveRole = access.role;
  }

  return {
    ...auth,
    activeBranchId,
    branchFilterIds,
    effectiveRole,
    ipAddress: extractClientIp(request),
  };
}

export function requireRole(scope: BranchScopeContext, allowedRoles: UserRole[]): void {
  if (!allowedRoles.includes(scope.effectiveRole)) {
    throw new HttpError(
      403,
      `غير مصرح: دورك الحالي (${scope.effectiveRole}) لا يملك صلاحية تنفيذ هذا الإجراء.`
    );
  }
}

const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  SUPER_ADMIN: ['*'],
  BRANCH_MANAGER: ['vehicles:read', 'vehicles:write', 'reports:read', 'leads:write', 'approvals:decide'],
  ACCOUNTANT: ['vehicles:read', 'reports:read', 'journal:read', 'journal:reverse', 'vouchers:write'],
  SALES_REP: ['vehicles:read', 'leads:write', 'quotes:write', 'invoices:create'],
};

export function requirePermission(scope: BranchScopeContext, permission: string): void {
  if (scope.isSuperAdmin) return;
  if (scope.customPermissions.includes('*') || scope.customPermissions.includes(permission)) {
    return;
  }
  const roleDefaults = DEFAULT_ROLE_PERMISSIONS[scope.effectiveRole] ?? [];
  if (roleDefaults.includes('*') || roleDefaults.includes(permission)) {
    return;
  }
  throw new HttpError(403, `غير مصرح: تفتقر للصلاحية المطلوبة (${permission}).`);
}

export function assertBranchAccess(scope: AuthContext, branchId: number): UserRole {
  const access = scope.branches.find((b) => b.branchId === branchId);
  if (!access) {
    throw new HttpError(403, `غير مصرح: لا تملك صلاحية الوصول للفرع رقم (${branchId}).`);
  }
  return access.role;
}

/**
 * Rule 5: Strip sensitive cost & profit fields from API responses for SALES_REP.
 */
export function sanitizeVehicleForRole<T extends Record<string, unknown>>(
  vehicle: T,
  role: UserRole
): T {
  if (role !== 'SALES_REP') return vehicle;
  const clone: Record<string, unknown> = { ...vehicle };
  delete clone.originalPurchasePrice;
  delete clone.capitalizedExpenses;
  delete clone.netProfit;
  if (Array.isArray(clone.expenses)) {
    clone.expenses = [];
  }
  return clone as T;
}

export function sanitizeInvoiceForRole<T extends Record<string, unknown>>(
  invoice: T,
  role: UserRole
): T {
  if (role !== 'SALES_REP') return invoice;
  const clone: Record<string, unknown> = { ...invoice };
  delete clone.costSnapshot;
  delete clone.netProfit;
  delete clone.marginBase;
  if (clone.vehicle && typeof clone.vehicle === 'object') {
    clone.vehicle = sanitizeVehicleForRole(clone.vehicle as Record<string, unknown>, role);
  }
  return clone as T;
}

export async function logAudit(
  db: Prisma.TransactionClient | typeof prisma,
  params: {
    userId?: number | null;
    branchId?: number | null;
    action: string;
    entity: string;
    entityId: string | number;
    before?: unknown;
    after?: unknown;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: params.userId ?? null,
      branchId: params.branchId ?? null,
      action: params.action,
      entity: params.entity,
      entityId: String(params.entityId),
      beforeJson: params.before !== undefined ? JSON.stringify(params.before) : null,
      afterJson: params.after !== undefined ? JSON.stringify(params.after) : null,
      ipAddress: params.ipAddress ?? null,
    },
  });
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.join('.') ? `${firstIssue.path.join('.')}: ` : ''}${firstIssue.message}`
      : 'بيانات الإدخال غير صالحة.';
    return NextResponse.json(
      { error: message, details: error.issues },
      { status: 400 }
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(', ')
        : String(error.meta?.target ?? '');
      return NextResponse.json(
        { error: target ? `القيمة مكررة مسبقاً للحقل: ${target}` : 'القيمة مكررة مسبقاً.' },
        { status: 400 }
      );
    }
    if (error.code === 'P2025') {
      return NextResponse.json(
        { error: 'السجل المطلوب غير موجود.' },
        { status: 400 }
      );
    }
    logger.error('Prisma known request error', error, { code: error.code });
    return NextResponse.json(
      { error: 'تعذر تنفيذ العملية على قاعدة البيانات.' },
      { status: 400 }
    );
  }

  logger.error('Unhandled API error', error);
  const msg =
    process.env.NODE_ENV === 'production'
      ? 'حدث خطأ داخلي في الخادم. يرجى المحاولة لاحقاً.'
      : error instanceof Error
      ? error.message
      : 'حدث خطأ غير متوقع في الخادم.';
  return NextResponse.json({ error: msg }, { status: 500 });
}
