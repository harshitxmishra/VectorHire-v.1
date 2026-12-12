import { NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';

export async function GET(req: Request) {
  const auth = await verifyServerAuth(req, 'workspace:read', new URL(req.url).searchParams.get('choose') !== '1');
  if (!auth.authorized) return auth.response;
  return NextResponse.json(auth.user, { headers: { 'Cache-Control': 'no-store' } });
}
