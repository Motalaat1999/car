import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';
import { vinSchema } from '@/lib/validation/vehicles';

const bulkSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  entity: z.enum(['CUSTOMERS', 'VEHICLES']),
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
});

export async function POST(request: NextRequest) {
  try {
    const body = bulkSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: body.entity === 'VEHICLES',
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    let imported = 0;
    const errors: Array<{ row: number; error: string }> = [];

    if (body.entity === 'CUSTOMERS') {
      for (let i = 0; i < body.rows.length; i++) {
        const r = body.rows[i];
        try {
          const name = String(r.name ?? '').trim();
          if (!name) throw new Error('اسم العميل مطلوب');
          await prisma.customer.create({
            data: {
              name,
              phone: r.phone ? String(r.phone) : null,
              taxId: r.taxId ? String(r.taxId) : null,
              customerType: r.customerType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL',
            },
          });
          imported += 1;
        } catch (e) {
          errors.push({ row: i + 1, error: e instanceof Error ? e.message : 'خطأ' });
        }
      }
    } else {
      const branchId = scope.activeBranchId as number;
      for (let i = 0; i < body.rows.length; i++) {
        const r = body.rows[i];
        try {
          const vin = vinSchema.parse(String(r.vin ?? ''));
          const make = String(r.make ?? '').trim();
          const model = String(r.model ?? '').trim();
          const year = Number(r.year);
          if (!make || !model || !year) throw new Error('البيانات الأساسية ناقصة');
          await prisma.vehicle.create({
            data: {
              branchId,
              vin,
              make,
              model,
              year,
              condition: r.condition === 'USED' ? 'USED' : 'NEW',
              ownershipType: 'OWNED',
              originalPurchasePrice: toPrismaDecimal((r.originalPurchasePrice as string | number) ?? 0),
              status: 'AVAILABLE',
            },
          });
          imported += 1;
        } catch (e) {
          errors.push({ row: i + 1, error: e instanceof Error ? e.message : 'خطأ' });
        }
      }
    }

    await logAudit(prisma, {
      userId: scope.userId,
      branchId: typeof scope.activeBranchId === 'number' ? scope.activeBranchId : null,
      action: `BULK_IMPORT_${body.entity}`,
      entity: body.entity,
      entityId: `${imported}`,
      after: { imported, errorCount: errors.length },
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json({ imported, failed: errors.length, errors });
  } catch (error) {
    return handleApiError(error);
  }
}
