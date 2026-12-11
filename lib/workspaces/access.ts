export const WORKSPACE_HEADER = 'x-workspace-id';
export const WORKSPACE_ROLES = ['owner', 'admin', 'recruiter', 'viewer'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export type WorkspacePermission = 'workspace:read' | 'recruitment:write' | 'recruitment:admin';

export interface WorkspaceMembership {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface WorkspaceAccess {
  id: string;
  email: string;
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
}

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return WORKSPACE_ROLES.some((role) => role === value);
}

export function permits(role: WorkspaceRole, permission: WorkspacePermission): boolean {
  if (permission === 'workspace:read') return true;
  if (permission === 'recruitment:write') return role !== 'viewer';
  return role === 'owner' || role === 'admin';
}

export function isWorkspaceId(value: string): boolean {
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function workspaceRoute(path: string): string {
  return path.toLowerCase().replace(/^\/api(?:\/v1)?(?=\/|$)/, '').replace(/\/$/, '');
}

export function isScopedRecruitmentRoute(path: string): boolean {
  return /^\/(?:candidate-directory|recruitment-reads|recruitment-writes|sensitive-reads|async-jobs|evidence-intelligence|evidence-evaluations)(?:\/|$)/.test(workspaceRoute(path));
}

export function requiresWorkspaceMutationBearer(path: string, method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method)
    && /^\/(?:recruitment-writes|sensitive-reads|async-jobs|evidence-evaluations|evidence-intelligence\/fixtures)(?:\/|$)/.test(workspaceRoute(path));
}

export function workspacePermissionForRequest(path: string, method: string): WorkspacePermission {
  const route = workspaceRoute(path);
  if (method === 'DELETE' || route.startsWith('/auth/google')
    || ['/datasets/import', '/candidates/import', '/candidates/import-test-results'].includes(route)) {
    return 'recruitment:admin';
  }
  if (!['GET', 'HEAD'].includes(method) || route.endsWith('/evaluate/stream')) return 'recruitment:write';
  return 'workspace:read';
}
