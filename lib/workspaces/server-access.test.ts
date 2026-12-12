import { describe, expect, it, vi } from 'vitest';
import { authorizeWorkspace, readSessionToken, readWorkspaceSelection } from './server-access';
import { workspacePermissionForRequest, type WorkspaceMembership } from './access';

const userId = '11111111-1111-4111-8111-111111111111';
const requestedWorkspace = '22222222-2222-4222-8222-222222222222';
const otherWorkspace = '33333333-3333-4333-8333-333333333333';
const member: WorkspaceMembership = { id: requestedWorkspace, name: 'Fixture workspace', role: 'viewer' };

const request = { token: 'fixture-session', permission: 'workspace:read' } as const;

function dependencies(rows = [member]) {
  return {
    identify: vi.fn().mockResolvedValue({ id: userId, email: 'fixture@example.test', user_metadata: { role: 'owner' } }),
    memberships: vi.fn().mockResolvedValue(rows),
  };
}

describe('server-owned workspace access', () => {
  it('denies missing and expired identity without querying membership', async () => {
    const deps = dependencies();
    deps.identify.mockResolvedValue(null);
    expect(await authorizeWorkspace({ ...request, token: null }, deps)).toMatchObject({ status: 401 });
    expect(await authorizeWorkspace(request, deps)).toMatchObject({ status: 401 });
    expect(deps.memberships).not.toHaveBeenCalled();
  });

  it('ignores user metadata and restricts a viewer to read', async () => {
    const deps = dependencies();
    expect(await authorizeWorkspace(request, deps)).toMatchObject({ access: { role: 'viewer', workspaceId: requestedWorkspace } });
    expect(await authorizeWorkspace({ ...request, permission: 'recruitment:write' }, deps)).toMatchObject({ status: 403 });
    expect(await authorizeWorkspace({ ...request, permission: 'recruitment:admin' }, deps)).toMatchObject({ status: 403 });
    expect(deps.memberships).toHaveBeenCalledWith(userId, undefined);
  });

  it('requires selection for multiple memberships and rejects foreign or malformed selectors', async () => {
    const deps = dependencies([member, { ...member, id: otherWorkspace, role: 'recruiter' }]);
    expect(await authorizeWorkspace(request, deps)).toMatchObject({ status: 409, workspaces: [{ id: requestedWorkspace }, { id: otherWorkspace }] });
    expect(await authorizeWorkspace({ ...request, workspaceId: otherWorkspace }, deps))
      .toMatchObject({ access: { role: 'recruiter', workspaceId: otherWorkspace } });
    expect(await authorizeWorkspace({ ...request, workspaceId: userId }, deps)).toMatchObject({ status: 403 });
    expect(await authorizeWorkspace({ ...request, workspaceId: 'invalid' }, deps)).toMatchObject({ status: 400 });
  });

  it('applies current roles immediately and denies missing or unavailable membership', async () => {
    const deps = dependencies();
    deps.memberships.mockResolvedValueOnce([{ ...member, role: 'admin' }])
      .mockResolvedValueOnce([member]).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Fixture outage'));
    const privileged = { ...request, permission: 'recruitment:admin' } as const;
    expect(await authorizeWorkspace(privileged, deps)).toMatchObject({ access: { role: 'admin' } });
    expect(await authorizeWorkspace(privileged, deps)).toMatchObject({ status: 403 });
    expect(await authorizeWorkspace(privileged, deps)).toMatchObject({ status: 403 });
    expect(await authorizeWorkspace(privileged, deps)).toMatchObject({ status: 503 });
  });

  it('auto-provisions a personal workspace on first login when no workspaceId is requested', async () => {
    const deps = {
      ...dependencies([]),
      provisionWorkspace: vi.fn().mockResolvedValue([{ id: requestedWorkspace, name: "fixture's Workspace", role: 'owner' as const }]),
    };
    const decision = await authorizeWorkspace(request, deps);
    expect(deps.provisionWorkspace).toHaveBeenCalledTimes(1);
    expect(decision).toMatchObject({ access: { workspaceId: requestedWorkspace, role: 'owner' } });
  });

  it('treats transport headers and workspace cookies as inputs and ranks destructive permissions consistently', () => {
    expect(readSessionToken('Basic nope', 'sb-access-token=fixture')).toBeNull();
    expect(readSessionToken(null, 'sb-access-token=%XX')).toBeNull();
    expect(readSessionToken('bearer current', 'sb-access-token=old')).toBe('current');
    expect(readWorkspaceSelection(undefined, 'vh-workspace=' + requestedWorkspace)).toBe(requestedWorkspace);
    expect(readWorkspaceSelection(otherWorkspace, 'vh-workspace=' + requestedWorkspace)).toBe(otherWorkspace);
    expect(workspacePermissionForRequest('/api/v1/datasets/import', 'POST')).toBe('recruitment:admin');
    expect(workspacePermissionForRequest('/api/candidates/4/evaluate/stream', 'GET')).toBe('recruitment:write');
  });
});
