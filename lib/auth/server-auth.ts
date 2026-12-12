import { NextResponse } from 'next/server';
import { WORKSPACE_HEADER, type WorkspacePermission } from '@/lib/workspaces/access';
import { authorizeWorkspace, readSessionToken, readWorkspaceSelection } from '@/lib/workspaces/server-access';

export async function verifyServerAuth(req: Request, permission: WorkspacePermission = 'workspace:read', useSavedWorkspace = true) {
  const result = await authorizeWorkspace({
    token: readSessionToken(req.headers.get('authorization'), req.headers.get('cookie')),
    workspaceId: readWorkspaceSelection(req.headers.get(WORKSPACE_HEADER), useSavedWorkspace ? req.headers.get('cookie') : null),
    permission,
  });

  if ('access' in result) return { authorized: true, user: result.access, response: undefined } as const;
  return {
    authorized: false,
    user: null,
    response: NextResponse.json(
      { error: result.message, ...(result.workspaces ? { workspaces: result.workspaces } : {}) },
      { status: result.status, headers: { 'Cache-Control': 'no-store' } },
    ),
  } as const;
}

/**
 * Defense-in-depth safeguard against accidental triggers of destructive operations.
 * NOTE: This is NOT an authentication or authorization mechanism.
 */
export function requireDestructiveConfirmation(req: Request): {
  confirmed: boolean;
  response?: NextResponse;
} {
  const confirmed = req.headers.get('x-confirm-destructive') === 'true';
  if (!confirmed) {
    return {
      confirmed: false,
      response: NextResponse.json(
        {
          error:
            "Confirmation header 'x-confirm-destructive: true' is required for destructive candidate operations.",
        },
        { status: 400 }
      ),
    };
  }
  return { confirmed: true };
}
