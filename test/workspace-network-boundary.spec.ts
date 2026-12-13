import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';
import { GET as getWorkspace } from '@/app/api/workspace/route';

const user = '11111111-1111-4111-8111-111111111111';
const first = '22222222-2222-4222-8222-222222222222';
const second = '33333333-3333-4333-8333-333333333333';
const auth = { Authorization: 'Bearer fixture-session' };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('workspace transport boundary', () => {
  it('denies signed-out recruiting requests and disables the Google setup helper in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    for (const path of ['/api/candidates', '/api/candidates/1/parse-resume', '/api/v1/ai/evaluate']) {
      const response = await proxy(new NextRequest('http://localhost' + path, {
        headers: { 'x-vh-verified-workspace': first },
      }));
      expect(response.status).toBe(401);
    }
    expect((await proxy(new NextRequest('http://localhost/api/auth/google/callback'))).status).toBe(404);
    expect((await proxy(new NextRequest('http://localhost/api/workspace'))).headers.get('x-middleware-next')).toBe('1');
  });

  it('queries membership for the verified subject and passes only current workspace fields', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'synthetic-client');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'synthetic-server');
    const io = vi.fn(async (input: string | URL | Request, options?: RequestInit) => {
      const request = new Request(input, options);
      const url = new URL(request.url);
      if (url.pathname === '/auth/v1/user') {
        expect(request.headers.get('apikey')).toBe('synthetic-client');
        return Response.json({ id: user, email: 'synthetic@example.test', user_metadata: { role: 'owner' } });
      }
      if (url.pathname === '/rest/v1/workspace_memberships') {
        expect(request.headers.get('apikey')).toBe('synthetic-server');
        expect(url.searchParams.get('user_id')).toBe('eq.' + user);
        expect(url.searchParams.get('status')).toBe('eq.active');
        expect(url.searchParams.get('workspace.status')).toBe('eq.active');
        const rows = [
          { workspace_id: first, role: 'viewer', workspace: { name: 'Fixture One' } },
          { workspace_id: second, role: 'recruiter', workspace: { name: 'Fixture Two' } },
        ];
        return Response.json(rows.filter((row) => !url.searchParams.has('workspace_id')
          || url.searchParams.get('workspace_id') === 'eq.' + row.workspace_id));
      }
      throw new Error('Unexpected synthetic endpoint');
    });
    vi.stubGlobal('fetch', io);

    const choices = await getWorkspace(new Request('http://localhost/api/workspace?choose=1', { headers: auth }));
    expect(choices.status).toBe(409);
    expect(await choices.json()).toMatchObject({ workspaces: [{ id: first }, { id: second }] });
    const selected = await getWorkspace(new Request('http://localhost/api/workspace', {
      headers: { ...auth, 'x-workspace-id': second, 'x-demo-role': 'owner' },
    }));
    expect(selected.status).toBe(200);
    expect(selected.headers.get('cache-control')).toBe('no-store');
    expect(await selected.json()).toEqual({
      id: user, email: 'synthetic@example.test', workspaceId: second, workspaceName: 'Fixture Two', role: 'recruiter',
    });
    const recruiting = await proxy(new NextRequest('http://localhost/api/candidates', {
      headers: { ...auth, 'x-workspace-id': second, 'x-vh-verified-workspace': first },
    }));
    expect(recruiting.headers.get('x-middleware-request-x-vh-verified-workspace')).toMatch(
      new RegExp('^' + second + '\\.[a-f0-9]{64}$')
    );
    expect(io).toHaveBeenCalledTimes(6);
  });
});
