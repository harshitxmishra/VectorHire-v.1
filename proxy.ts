import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { NextRequest, NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';
import { isScopedRecruitmentRoute, workspacePermissionForRequest } from '@/lib/workspaces/access';
import { legacyHttpOperationsAvailable, legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/$/, '');
  if (path === '/api/workspace' || path === '/api/auth/demo' || path === '/api/v1/workspace'
    || /^\/api\/v1\/health(?:\/(?:live|ready))?$/.test(path)) return NextResponse.next();

  if (!scopedOperationsAvailable()) {
    return NextResponse.json({ error: 'Recruiting operations are restricted pending workspace data scoping.' }, { status: 503 });
  }

  if (legacyOperationsAvailable() && path === '/api/offer-access' && ['GET', 'POST'].includes(request.method)) return NextResponse.next();

  if ((!path.startsWith('/api/v1/') || !isScopedRecruitmentRoute(path)) && !legacyHttpOperationsAvailable()) {
    return NextResponse.json({ error: 'Legacy operations require explicit isolated fixture access.' }, { status: 503 });
  }

  const auth = await verifyServerAuth(request, workspacePermissionForRequest(path, request.method));
  return auth.authorized ? NextResponse.next() : auth.response;
}

export const config = { matcher: '/api/:path*' };
