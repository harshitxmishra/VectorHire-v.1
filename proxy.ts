import { NextRequest, NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';
import { workspacePermissionForRequest } from '@/lib/workspaces/access';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/$/, '');
  if (path === '/api/workspace' || path === '/api/auth/demo' || path === '/api/v1/workspace'
    || /^\/api\/v1\/health(?:\/(?:live|ready))?$/.test(path)) return NextResponse.next();

  if (!legacyOperationsAvailable()) {
    return NextResponse.json({ error: 'Recruiting operations are restricted pending workspace data scoping.' }, { status: 503 });
  }

  const auth = await verifyServerAuth(request, workspacePermissionForRequest(path, request.method));
  return auth.authorized ? NextResponse.next() : auth.response;
}

export const config = { matcher: '/api/:path*' };
