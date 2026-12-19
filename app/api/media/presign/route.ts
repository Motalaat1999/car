import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { createPresignedUploadUrl } from '@/lib/storage/s3';

const presignSchema = z.object({
  folder: z.enum(['vehicles', 'documents', 'contracts', 'employees']).default('vehicles'),
  filename: z.string().trim().min(1).max(160),
  contentType: z.string().trim().min(3).max(100),
});

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const body = presignSchema.parse(await request.json());
    const presign = createPresignedUploadUrl(body);
    return NextResponse.json(presign);
  } catch (error) {
    return handleApiError(error);
  }
}
