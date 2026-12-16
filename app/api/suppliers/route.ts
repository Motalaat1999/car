import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';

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
    const data = await request.json();
    if (!data.name) {
      return NextResponse.json({ error: 'اسم المورد مطلوب.' }, { status: 400 });
    }
    const supplier = await prisma.supplier.create({
      data: {
        name: String(data.name).trim(),
        taxId: data.taxId || null,
        crNumber: data.crNumber || null,
        phone: data.phone || null,
        address: data.address || null,
        city: data.city || null,
      },
    });
    return NextResponse.json(supplier, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
