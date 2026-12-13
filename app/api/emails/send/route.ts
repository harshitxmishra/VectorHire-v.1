import { NextResponse } from 'next/server';
import { EMAIL_DISPATCH_RESTRICTED } from '@/lib/services/email-service';

export async function POST() {
  return NextResponse.json({ status: 'failed', error: EMAIL_DISPATCH_RESTRICTED }, { status: 503 });
}
