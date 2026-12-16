import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/crypto';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const users = await prisma.user.findMany({
      where: scope.isSuperAdmin
        ? undefined
        : {
            branchAccesses: {
              some: { branchId: { in: scope.branchFilterIds } },
            },
          },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        createdAt: true,
        branchAccesses: {
          include: {
            branch: { select: { id: true, code: true, nameAr: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
    });

    return NextResponse.json(users);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);

    const body = await request.json();
    const { name, email, password, phone, accesses } = body as {
      name: string;
      email: string;
      password: string;
      phone?: string;
      accesses: Array<{ branchId: number; role: string }>;
    };

    if (!name || !email || !password || !Array.isArray(accesses) || accesses.length === 0) {
      return NextResponse.json(
        { error: 'الاسم والبريد وكلمة المرور وصلاحية فرع واحد على الأقل مطلوبة.' },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          passwordHash: hashPassword(password),
          phone: phone || null,
          isActive: true,
          branchAccesses: {
            create: accesses.map((a) => ({
              branchId: Number(a.branchId),
              role: a.role,
            })),
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          branchAccesses: { include: { branch: true } },
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        action: 'CREATE_USER',
        entity: 'User',
        entityId: user.id,
        after: { email: user.email, accesses },
        ipAddress: scope.ipAddress,
      });

      return user;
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
    const userId = parseInt(body.id, 10);
    if (!userId) throw new Error('معرف المستخدم مطلوب.');

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id: userId } });
      if (!existing) throw new Error('المستخدم غير موجود.');

      await tx.user.update({
        where: { id: userId },
        data: {
          name: body.name ?? existing.name,
          phone: body.phone !== undefined ? body.phone : existing.phone,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
          ...(body.password ? { passwordHash: hashPassword(body.password) } : {}),
        },
      });

      if (Array.isArray(body.accesses)) {
        await tx.userBranchAccess.deleteMany({ where: { userId } });
        if (body.accesses.length > 0) {
          await tx.userBranchAccess.createMany({
            data: body.accesses.map((a: { branchId: number; role: string }) => ({
              userId,
              branchId: Number(a.branchId),
              role: a.role,
            })),
          });
        }
      }

      await logAudit(tx, {
        userId: scope.userId,
        action: 'UPDATE_USER',
        entity: 'User',
        entityId: userId,
        after: { isActive: body.isActive, accesses: body.accesses },
        ipAddress: scope.ipAddress,
      });

      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          branchAccesses: { include: { branch: true } },
        },
      });
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
