import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { processPendingZatcaQueue } from '@/lib/zatca/ZatcaQueueService';

function isAuthorizedCronRequest(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      return NextResponse.json({ error: 'Unauthorized cron invocation.' }, { status: 401 });
    }
    const result = await processPendingZatcaQueue();
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (isAuthorizedCronRequest(request)) {
      const result = await processPendingZatcaQueue();
      return NextResponse.json(result);
    }

    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const result = await processPendingZatcaQueue(scope.branchFilterIds);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
