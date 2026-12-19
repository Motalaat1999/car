import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError, logAudit, resolveBranchScope } from '@/lib/auth';

const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(160),
  customerType: z.enum(['INDIVIDUAL', 'COMPANY', 'FINANCE_BANK', 'CONSIGNOR']).optional().default('INDIVIDUAL'),
  taxId: z.string().trim().max(20).optional().nullable(),
  crNumber: z.string().trim().max(30).optional().nullable(),
  nationalId: z.string().trim().max(30).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  address: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    await getAuthContext(request);
    const type = request.nextUrl.searchParams.get('type');
    const customers = await prisma.customer.findMany({
      where: type && type !== 'ALL' ? { customerType: type } : undefined,
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(customers);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const data = createCustomerSchema.parse(await request.json());
    const customer = await prisma.customer.create({
      data: {
        name: data.name,
        customerType: data.customerType,
        taxId: data.taxId || null,
        crNumber: data.crNumber || null,
        nationalId: data.nationalId || null,
        phone: data.phone || null,
        email: data.email || null,
        address: data.address || null,
        city: data.city || null,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_CUSTOMER',
      entity: 'Customer',
      entityId: customer.id,
      after: { name: customer.name, customerType: customer.customerType },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
