import { NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';

export async function GET(req: Request) {
  const useSavedWorkspace = new URL(req.url).searchParams.get('choose') !== '1';
  let auth = await verifyServerAuth(req, 'workspace:read', useSavedWorkspace);
  if (!auth.authorized && auth.response.status === 403 && useSavedWorkspace && !req.headers.has(WORKSPACE_HEADER)) {
    auth = await verifyServerAuth(req, 'workspace:read', false);
  }
  if (!auth.authorized) return auth.response;
  return NextResponse.json(auth.user, { headers: { 'Cache-Control': 'no-store' } });
}
