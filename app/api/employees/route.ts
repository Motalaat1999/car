import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createEmployeeSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  userId: z.coerce.number().int().positive().optional().nullable(),
  employeeNumber: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(140),
  nationalId: z.string().trim().min(8).max(20),
  jobTitle: z.string().trim().min(2).max(100),
  basicSalary: z.coerce.number().positive(),
  housingAllow: z.coerce.number().min(0).default(0),
  transportAllow: z.coerce.number().min(0).default(0),
  gosiRateEmp: z.coerce.number().min(0).max(0.5).default(0.0975),
  gosiRateComp: z.coerce.number().min(0).max(0.5).default(0.1175),
  hireDate: z.string().min(4),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const employees = await prisma.employee.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        loans: { where: { status: 'ACTIVE' } },
      },
      orderBy: { id: 'asc' },
    });
    return NextResponse.json(employees);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createEmployeeSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER']);
    const branchId = scope.activeBranchId as number;

    const employee = await prisma.employee.create({
      data: {
        branchId,
        userId: body.userId ?? null,
        employeeNumber: body.employeeNumber.toUpperCase(),
        fullName: body.fullName,
        nationalId: body.nationalId,
        jobTitle: body.jobTitle,
        basicSalary: toPrismaDecimal(body.basicSalary),
        housingAllow: toPrismaDecimal(body.housingAllow),
        transportAllow: toPrismaDecimal(body.transportAllow),
        gosiRateEmp: new Prisma.Decimal(body.gosiRateEmp.toFixed(4)),
        gosiRateComp: new Prisma.Decimal(body.gosiRateComp.toFixed(4)),
        hireDate: new Date(body.hireDate),
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_EMPLOYEE',
      entity: 'Employee',
      entityId: employee.id,
      after: { employeeNumber: employee.employeeNumber, fullName: employee.fullName },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(employee, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
