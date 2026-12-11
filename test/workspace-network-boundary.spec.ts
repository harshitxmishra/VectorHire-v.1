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
  it('keeps every hosted legacy recruiting path behind the restriction', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    for (const path of ['/api/candidates', '/api/candidates/1/parse-resume', '/api/v1/ai/evaluate', '/api/auth/google/callback', '/api/offer-access', '/api/v1/recruitment-writes/jobs', '/api/v1/async-jobs/dataset-import', '/api/v1/sensitive-reads/datasets', '/api/v1/evidence-intelligence/candidates/7/dossier', '/api/v1/evidence-evaluations/jobs/11/rubric']) {
      const response = await proxy(new NextRequest('http://localhost' + path, { headers: auth }));
      expect(response.status).toBe(503);
    }
    expect((await proxy(new NextRequest('http://localhost/api/workspace'))).headers.get('x-middleware-next')).toBe('1');
  });

  it('keeps legacy HTTP paths closed during normal scoped fixture development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_HTTP', 'false');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', '');
    const io = vi.fn();
    vi.stubGlobal('fetch', io);
    const result = await proxy(new NextRequest('http://localhost/api/candidates'));
    expect(result.status).toBe(503);
    expect(io).not.toHaveBeenCalled();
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
        expect(request.headers.get('apikey')).toBe('synthetic-client');
        expect(request.headers.get('authorization')).toBe('Bearer fixture-session');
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
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_HTTP', 'false');
    vi.stubEnv('SUPABASE_URL', '');
    for (const path of ['/api/v1/evidence-intelligence/candidates/7/dossier', '/api/v1/evidence-evaluations/jobs/11/rubric']) {
      const response = await proxy(new NextRequest('http://localhost' + path, {
        headers: { ...auth, 'x-workspace-id': second },
      }));
      expect(response.headers.get('x-middleware-next')).toBe('1');
    }
    expect(io).toHaveBeenCalledTimes(8);
  });
});
