import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const limit = Math.min(200, parseInt(request.nextUrl.searchParams.get('limit') || '50', 10));

    const logs = await prisma.auditLog.findMany({
      where: scope.isSuperAdmin && scope.activeBranchId === 'ALL'
        ? undefined
        : {
            OR: [
              { branchId: { in: scope.branchFilterIds } },
              { branchId: null },
            ],
          },
      include: {
        user: { select: { name: true, email: true } },
        branch: { select: { nameAr: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json(logs);
  } catch (error) {
    return handleApiError(error);
  }
}
