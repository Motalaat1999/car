import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  HttpError,
  requireRole,
  sanitizeVehicleForRole,
  type BranchScopeContext,
} from '@/lib/auth';
import { createUserSchema } from '@/lib/validation/users';
import { createVehicleSchema } from '@/lib/validation/vehicles';
import { createSaleInvoiceSchema } from '@/lib/validation/invoices';
import { signSessionToken } from '@/lib/crypto';
import { GET as getReports } from '@/app/api/reports/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => ({
        id: 99,
        name: 'Sales Rep',
        email: 'rep@autoerp.test',
        isActive: true,
        branchAccesses: [
          {
            role: 'SALES_REP',
            branchId: 1,
            branch: {
              id: 1,
              code: 'RYD-01',
              nameAr: 'الرياض',
              nameEn: 'Riyadh',
              isMain: true,
              isActive: true,
            },
          },
        ],
      })),
    },
    branch: {
      findMany: vi.fn(async () => []),
    },
  },
}));

describe('RBAC, branch isolation, and validation security', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects SALES_REP on /api/reports with 403', async () => {
    const token = signSessionToken(99, 'rep@autoerp.test', 3600, {
      role: 'SALES_REP',
      allowedBranchIds: [1],
    });
    const req = new NextRequest('http://localhost:3000/api/reports?branchId=1', {
      headers: { Authorization: `Bearer ${token}` },
    });

    const res = await getReports(req);
    expect(res.status).toBe(403);
  });

  it('rejects unauthorized role in requireRole', () => {
    const scope: BranchScopeContext = {
      userId: 99,
      name: 'Sales Rep',
      email: 'rep@autoerp.test',
      isSuperAdmin: false,
      highestRole: 'SALES_REP',
      allowedBranchIds: [1],
      branches: [
        {
          branchId: 1,
          branchCode: 'RYD-01',
          branchNameAr: 'الرياض',
          branchNameEn: 'Riyadh',
          isMain: true,
          role: 'SALES_REP',
        },
      ],
      activeBranchId: 1,
      branchFilterIds: [1],
      effectiveRole: 'SALES_REP',
      organizationId: null,
      customPermissions: [],
      ipAddress: null,
    };

    expect(() =>
      requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'])
    ).toThrow(HttpError);
  });

  it('rejects SALES_REP accessing another branch on /api/reports', async () => {
    const token = signSessionToken(99, 'rep@autoerp.test', 3600, {
      role: 'SALES_REP',
      allowedBranchIds: [1],
    });
    const req = new NextRequest('http://localhost:3000/api/reports?branchId=2', {
      headers: { Authorization: `Bearer ${token}` },
    });

    const res = await getReports(req);
    expect(res.status).toBe(403);
  });

  it('strips sensitive cost fields from vehicles for SALES_REP', () => {
    const raw = {
      id: 1,
      vin: '1HGCM82633A004352',
      originalPurchasePrice: '100000',
      capitalizedExpenses: '5000',
      netProfit: '15000',
      expenses: [{ id: 1, amount: '5000' }],
    };
    const sanitized = sanitizeVehicleForRole(raw, 'SALES_REP');
    expect(sanitized.originalPurchasePrice).toBeUndefined();
    expect(sanitized.capitalizedExpenses).toBeUndefined();
    expect(sanitized.netProfit).toBeUndefined();
    expect(sanitized.expenses).toEqual([]);
  });

  it('rejects fake roles and weak passwords via createUserSchema', () => {
    const fakeRole = createUserSchema.safeParse({
      name: 'Test',
      email: 'test@autoerp.sa',
      password: 'Password123',
      accesses: [{ branchId: 1, role: 'OWNER_GOD_MODE' }],
    });
    expect(fakeRole.success).toBe(false);

    const weakPassword = createUserSchema.safeParse({
      name: 'Test',
      email: 'test@autoerp.sa',
      password: 'weak',
      accesses: [{ branchId: 1, role: 'ACCOUNTANT' }],
    });
    expect(weakPassword.success).toBe(false);
  });

  it('validates VIN and B2B tax ID rules via Zod schemas', () => {
    expect(
      createVehicleSchema.safeParse({
        vin: 'SHORT',
        make: 'Toyota',
        model: 'Camry',
        year: 2025,
      }).success
    ).toBe(false);

    expect(
      createSaleInvoiceSchema.safeParse({
        vehicleId: 1,
        salePrice: 100000,
        customerTaxId: '12345',
      }).success
    ).toBe(false);

    expect(
      createSaleInvoiceSchema.safeParse({
        vehicleId: 1,
        salePrice: 100000,
        customerTaxId: '300123456700003',
      }).success
    ).toBe(true);
  });

  it('throws fatal error in production when SESSION_SECRET is missing', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_SECRET', '');
    vi.stubEnv('AUTH_SECRET', '');
    const cryptoMod = await import('@/lib/crypto');
    expect(() => cryptoMod.signSessionToken(1, 'admin@autoerp.sa')).toThrow(/SESSION_SECRET/);
  });
});
