import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError } from '@/lib/auth';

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
    await getAuthContext(request);
    const data = await request.json();
    if (!data.name) {
      return NextResponse.json({ error: 'الاسم مطلوب.' }, { status: 400 });
    }
    const customer = await prisma.customer.create({
      data: {
        name: String(data.name).trim(),
        customerType: data.customerType || 'INDIVIDUAL',
        taxId: data.taxId || null,
        crNumber: data.crNumber || null,
        nationalId: data.nationalId || null,
        phone: data.phone || null,
        email: data.email || null,
        address: data.address || null,
        city: data.city || null,
      },
    });
    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
