import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { roundMoney, sumDec, toDec, toPrismaDecimal } from '@/lib/money';
import Decimal from 'decimal.js';

const createRunSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const runs = await prisma.payrollRun.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        payslips: { include: { employee: { select: { fullName: true, employeeNumber: true } } } },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    return NextResponse.json(runs);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createRunSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const run = await prisma.$transaction(async (tx) => {
      const employees = await tx.employee.findMany({
        where: { branchId, isActive: true },
        include: { loans: { where: { status: 'ACTIVE' } } },
      });
      if (employees.length === 0) throw new Error('لا يوجد موظفون نشطون في هذا الفرع.');

      const payslipInputs = [];
      let totalGross = new Decimal(0);
      let totalNet = new Decimal(0);

      for (const emp of employees) {
        const basic = roundMoney(emp.basicSalary);
        const allowances = roundMoney(toDec(emp.housingAllow).plus(toDec(emp.transportAllow)));
        const gross = roundMoney(basic.plus(allowances));

        let commTotal = new Decimal(0);
        if (emp.userId) {
          const approvedComms = await tx.salesCommission.findMany({
            where: { branchId, salesRepId: emp.userId, status: 'APPROVED' },
            select: { commissionAmount: true },
          });
          commTotal = roundMoney(sumDec(approvedComms.map((c) => c.commissionAmount)));
        }

        const gosiDeduction = roundMoney(gross.times(toDec(emp.gosiRateEmp)));
        const loanDeduction = roundMoney(
          sumDec(
            emp.loans.map((l) =>
              Decimal.min(toDec(l.monthlyDeduction), toDec(l.remainingAmount))
            )
          )
        );
        const net = roundMoney(gross.plus(commTotal).minus(gosiDeduction).minus(loanDeduction));

        totalGross = totalGross.plus(gross);
        totalNet = totalNet.plus(net);

        payslipInputs.push({
          employeeId: emp.id,
          basicSalary: toPrismaDecimal(basic),
          allowances: toPrismaDecimal(allowances),
          commissionsTotal: toPrismaDecimal(commTotal),
          gosiDeduction: toPrismaDecimal(gosiDeduction),
          loanDeduction: toPrismaDecimal(loanDeduction),
          netSalary: toPrismaDecimal(net),
        });
      }

      const created = await tx.payrollRun.create({
        data: {
          branchId,
          year: body.year,
          month: body.month,
          status: 'DRAFT',
          totalGross: toPrismaDecimal(totalGross),
          totalNet: toPrismaDecimal(totalNet),
          payslips: { create: payslipInputs },
        },
        include: { payslips: true },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_PAYROLL_RUN',
        entity: 'PayrollRun',
        entityId: created.id,
        after: { year: body.year, month: body.month, totalNet: totalNet.toFixed(2) },
        ipAddress: scope.ipAddress,
      });

      return created;
    });

    return NextResponse.json(run, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
