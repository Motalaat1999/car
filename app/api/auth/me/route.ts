import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, handleApiError } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    return NextResponse.json(auth);
  } catch (error) {
    return handleApiError(error);
  }
}
