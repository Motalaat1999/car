import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  getAuthContext,
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
} from '@/lib/auth';
import { Acc } from '@/lib/accounting/constants';
import { toPrismaDecimal } from '@/lib/money';

const createBranchSchema = z.object({
  code: z.string().trim().min(2).max(30),
  nameAr: z.string().trim().min(2).max(160),
  nameEn: z.string().trim().max(160).optional().nullable(),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().max(255).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  crNumber: z.string().trim().max(30).optional().nullable(),
  isMain: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    const branches = await prisma.branch.findMany({
      where: { id: { in: auth.allowedBranchIds } },
      include: {
        zatcaEgsUnit: {
          select: {
            status: true,
            environment: true,
            icv: true,
            egsSerial: true,
          },
        },
        _count: {
          select: {
            vehicles: true,
            invoices: true,
            userAccesses: true,
          },
        },
      },
      orderBy: [{ isMain: 'desc' }, { id: 'asc' }],
    });
    return NextResponse.json(branches);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);

    const body = createBranchSchema.parse(await request.json());
    const { code, nameAr, nameEn, city, address, phone, crNumber, isMain } = body;

    const created = await prisma.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          code: code.toUpperCase(),
          nameAr,
          nameEn: nameEn || nameAr,
          city,
          address: address || null,
          phone: phone || null,
          crNumber: crNumber || null,
          isMain,
          isActive: true,
        },
      });

      const cashAcc = await tx.account.findUnique({ where: { code: Acc.Cash } });
      const bankAcc = await tx.account.findUnique({ where: { code: Acc.Bank } });

      if (cashAcc) {
        await tx.branchCashAccount.create({
          data: {
            branchId: branch.id,
            accountId: cashAcc.id,
            code: `${branch.code}-CASH-01`,
            nameAr: `الصندوق الرئيسي — ${branch.nameAr}`,
            type: 'CASH_SAFE',
            balance: toPrismaDecimal(0),
          },
        });
      }
      if (bankAcc) {
        await tx.branchCashAccount.create({
          data: {
            branchId: branch.id,
            accountId: bankAcc.id,
            code: `${branch.code}-BANK-01`,
            nameAr: `الحساب البنكي — ${branch.nameAr}`,
            type: 'BANK_ACCOUNT',
            balance: toPrismaDecimal(0),
          },
        });
      }

      await tx.zatcaEgsUnit.create({
        data: {
          branchId: branch.id,
          egsSerial: `1-AutoERP|2-${branch.code}|3-${String(branch.id).padStart(3, '0')}`,
          modelName: `AutoERP-${branch.code}`,
          crn: branch.crNumber,
          vatName: branch.nameAr,
          location: branch.city,
          environment: 'SANDBOX',
          status: 'DRAFT',
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: branch.id,
        action: 'CREATE_BRANCH',
        entity: 'Branch',
        entityId: branch.id,
        after: branch,
        ipAddress: scope.ipAddress,
      });

      return branch;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);

    const body = await request.json();
    const id = parseInt(body.id, 10);
    if (!id) throw new Error('معرف الفرع مطلوب.');

    const before = await prisma.branch.findUnique({ where: { id } });
    if (!before) throw new Error('الفرع غير موجود.');

    const updated = await prisma.branch.update({
      where: { id },
      data: {
        nameAr: body.nameAr ?? before.nameAr,
        nameEn: body.nameEn ?? before.nameEn,
        city: body.city ?? before.city,
        address: body.address !== undefined ? body.address : before.address,
        phone: body.phone !== undefined ? body.phone : before.phone,
        crNumber: body.crNumber !== undefined ? body.crNumber : before.crNumber,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : before.isActive,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId: id,
      action: 'UPDATE_BRANCH',
      entity: 'Branch',
      entityId: id,
      before,
      after: updated,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
