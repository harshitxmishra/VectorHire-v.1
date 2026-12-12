import { createClient } from '@supabase/supabase-js';
import {
  isWorkspaceId, isWorkspaceRole, permits,
  type WorkspaceAccess, type WorkspaceMembership, type WorkspacePermission,
} from './access';

interface Identity {
  id: string;
  email: string;
}

export type AccessFailure = { status: 400 | 401 | 403 | 409 | 503; message: string; workspaces?: WorkspaceMembership[] };
export type AccessDecision = { access: WorkspaceAccess } | AccessFailure;

export interface WorkspaceAccessDependencies {
  identify(token: string): Promise<Identity | null>;
  memberships(userId: string, workspaceId?: string): Promise<WorkspaceMembership[]>;
  provisionWorkspace?(identity: Identity): Promise<WorkspaceMembership[]>;
}

export async function authorizeWorkspace(
  { token, workspaceId, permission }: { token: string | null; workspaceId?: string; permission: WorkspacePermission },
  dependencies: WorkspaceAccessDependencies = serverDependencies,
): Promise<AccessDecision> {
  if (!token) return { status: 401, message: 'A valid session is required.' };
  if (workspaceId !== undefined && !isWorkspaceId(workspaceId)) {
    return { status: 400, message: 'Invalid workspace identifier.' };
  }

  try {
    const identity = await dependencies.identify(token);
    if (!identity) return { status: 401, message: 'A valid session is required.' };

    let rows = await dependencies.memberships(identity.id, workspaceId?.toLowerCase());
    let workspaces = rows.filter((row) => isWorkspaceRole(row.role) && isWorkspaceId(row.id)
      && (workspaceId === undefined || row.id === workspaceId.toLowerCase()));
    if (!workspaces.length && workspaceId === undefined && dependencies.provisionWorkspace) {
      rows = await dependencies.provisionWorkspace(identity);
      workspaces = rows.filter((row) => isWorkspaceRole(row.role) && isWorkspaceId(row.id));
    }
    if (!workspaces.length) return { status: 403, message: 'Active workspace membership is required.' };
    if (workspaces.length !== 1) {
      return { status: 409, message: 'Select a workspace.', workspaces };
    }

    const workspace = workspaces[0];
    if (!permits(workspace.role, permission)) return { status: 403, message: 'Workspace permission denied.' };
    return {
      access: { ...identity, workspaceId: workspace.id, workspaceName: workspace.name, role: workspace.role },
    };
  } catch {
    return { status: 503, message: 'Workspace authorization is temporarily unavailable.' };
  }
}

export function readSessionToken(authorization?: string | null, cookie?: string | null): string | null {
  if (authorization != null) return /^Bearer ([^\s,]+)$/i.exec(authorization)?.[1] ?? null;
  const raw = cookie?.match(/(?:^|;\s*)sb-access-token=([^;]+)/)?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function readWorkspaceSelection(header?: string | null, cookie?: string | null): string | undefined {
  if (header != null) return header;
  return cookie?.match(/(?:^|;\s*)vh-workspace=([^;]+)/)?.[1];
}

const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };

const serverDependencies: WorkspaceAccessDependencies = {
  async identify(token) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('Missing identity configuration');
    const { data, error } = await createClient(url, key, authOptions).auth.getUser(token);
    if (error && (error.status === undefined || error.status >= 500)) throw error;
    if (error || !data.user || data.user.is_anonymous || !isWorkspaceId(data.user.id)) return null;
    return { id: data.user.id, email: data.user.email ?? '' };
  },

  async memberships(userId, workspaceId) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Missing membership configuration');

    let query = createClient(url, key, authOptions)
      .from('workspace_memberships')
      .select('workspace_id, role, workspace:workspaces!inner(name)')
      .eq('user_id', userId)
      .eq('status', 'active')
      .eq('workspace.status', 'active')
      .order('workspace_id');
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query.limit(101);
    if (error || !data || data.length > 100) throw new Error('Membership lookup unavailable');
    return data.flatMap((row) => {
      const workspace = row.workspace as unknown as { name: unknown } | null;
      return workspace && typeof workspace.name === 'string' && isWorkspaceRole(row.role)
        ? [{ id: row.workspace_id, name: workspace.name, role: row.role }]
        : [];
    });
  },

  async provisionWorkspace(identity) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Missing provisioning configuration');

    const handle = identity.email ? identity.email.split('@')[0].trim() : '';
    const workspaceName = handle ? `${handle.slice(0, 120)}'s Workspace` : 'My Workspace';
    const { error } = await createClient(url, key, authOptions).rpc('provision_default_workspace', {
      p_user_id: identity.id,
      p_name: workspaceName,
    });
    if (error) throw new Error('Workspace provisioning failed');
    return serverDependencies.memberships(identity.id);
  },
};
