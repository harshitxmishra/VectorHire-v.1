import { NextRequest, NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';
import { workspacePermissionForRequest } from '@/lib/workspaces/access';
import { encodeWorkspaceContext, VERIFIED_WORKSPACE_HEADER } from '@/lib/workspaces/request-context';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/$/, '');
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(VERIFIED_WORKSPACE_HEADER);

  if (path.startsWith('/api/auth/google') && process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  if (path === '/api/workspace' || path === '/api/auth/demo' || path === '/api/v1/workspace'
    || /^\/api\/v1\/health(?:\/(?:live|ready))?$/.test(path)
    || (/^\/api\/offers\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\/pdf)?$/.test(path))) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const auth = await verifyServerAuth(request, workspacePermissionForRequest(path, request.method));
  if (!auth.authorized || !auth.user) {
    return auth.response ?? NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  if (!path.startsWith('/api/v1/')) {
    requestHeaders.set(VERIFIED_WORKSPACE_HEADER, encodeWorkspaceContext(auth.user.workspaceId));
  }
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = { matcher: '/api/:path*' };
