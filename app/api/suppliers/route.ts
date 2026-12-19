import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  taxId: z.string().trim().max(20).optional().nullable(),
  crNumber: z.string().trim().max(30).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    await getAuthContext(request);
    const suppliers = await prisma.supplier.findMany({
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(suppliers);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const data = createSupplierSchema.parse(await request.json());
    const supplier = await prisma.supplier.create({
      data: {
        name: data.name,
        taxId: data.taxId || null,
        crNumber: data.crNumber || null,
        phone: data.phone || null,
        address: data.address || null,
        city: data.city || null,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_SUPPLIER',
      entity: 'Supplier',
      entityId: supplier.id,
      after: { name: supplier.name },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(supplier, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
