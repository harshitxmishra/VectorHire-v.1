import { afterEach, expect, it, vi } from 'vitest';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthModule } from '../../src/auth/auth.module';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { CandidateReadController } from '../../src/candidates/candidate-read.controller';
import { CandidateReadRepository } from '../../src/candidates/candidate-read.repository';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('serves projected, workspace-scoped candidate reads and fails closed', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-client');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-server');

  const user = '11111111-1111-4111-8111-111111111111';
  const workspace = '22222222-2222-4222-8222-222222222222';
  const foreign = '33333333-3333-4333-8333-333333333333';
  const token = 'Bearer synthetic-session';
  const candidate = {
    id: 1, full_name: 'Synthetic Applicant', email: 'fixture@example.test',
    college: null, branch: null, status: 'new', test_code: null, test_la: null,
    ai_score: 0, created_at: '2026-01-01T00:00:00Z', resume_url: 'must be stripped',
  };
  let active = true;
  let dbCalls = 0;
  let scenario = 'ok';
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    const url = new URL(outgoing.url);
    expect(url.hostname).toBe('127.0.0.1');
    expect(outgoing.headers.get('apikey')).toBe('fixture-client');
    expect(outgoing.headers.get('authorization')).toBe(token);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: user });
    if (url.pathname === '/rest/v1/workspace_memberships') {
      if (scenario === 'membership-schema') return Response.json({ code: 'PGRST205', message: 'private database diagnostic' }, { status: 404 });
      return Response.json(active && url.searchParams.get('workspace_id') === 'eq.' + workspace
        ? [{ workspace_id: workspace, role: 'viewer', workspace: { name: 'Fixture' } }] : []);
    }

    dbCalls++;
    expect(outgoing.headers.get('x-workspace-id')).toBe(workspace);
    if (scenario === 'error') return Response.json({ code: 'XX000', message: 'private database diagnostic' }, { status: 500 });
    if (scenario === 'schema') return Response.json({ code: 'PGRST202', message: 'private database diagnostic' }, { status: 404 });
    if (scenario === 'permission') return Response.json({ code: '42501', message: 'private database diagnostic' }, { status: 403 });
    if (url.pathname === '/rest/v1/rpc/candidate_directory_v1') {
      const filters = await outgoing.json();
      return Response.json(scenario === 'bad-shape' ? { total: 1, candidates: [{ ...candidate, ai_score: 101 }] }
        : filters.p_search === 'missing' ? { total: 0, candidates: [] } : { total: 1, candidates: [candidate] });
    }
    if (url.pathname === '/rest/v1/candidates') {
      expect(url.searchParams.get('workspace_id')).toBe('eq.' + workspace);
      expect(url.searchParams.get('select')).not.toContain('resume_url');
      return Response.json(url.searchParams.get('id') === 'eq.1'
        ? [{ ...candidate, cgpa: 8.5, github: null, parsing_status: 'success' }] : []);
    }
    throw new Error('Unexpected synthetic endpoint');
  }));

  const fixture = await Test.createTestingModule({
    imports: [AuthModule],
    controllers: [CandidateReadController],
    providers: [
      CandidateReadRepository,
      { provide: APP_GUARD, useClass: SupabaseAuthGuard },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  }).compile();
  const app = fixture.createNestApplication();
  app.setGlobalPrefix('api/v1');
  await app.init();
  try {
    const api = request(app.getHttpServer());
    const path = '/api/v1/candidate-directory';
    const read = (suffix = '', selected = workspace) => api.get(path + suffix)
      .set('Authorization', token).set('x-workspace-id', selected);

    await api.get(path).expect(401);
    const page = await read('?page=1&limit=1&sortBy=ai_score&minScore=0').expect(200);
    expect(page.headers['cache-control']).toBe('private, no-store');
    expect(page.body).toMatchObject({ total: 1, page: 1, limit: 1, totalPages: 1, candidates: [{ id: 1, ai_score: 0 }] });
    expect(page.body.candidates[0]).not.toHaveProperty('resume_url');
    expect((await read('?search=missing').expect(200)).body).toMatchObject({ total: 0, candidates: [] });

    const detail = await read('/1').expect(200);
    expect(detail.body).toMatchObject({ id: 1, cgpa: 8.5, ai_score: 0 });
    expect(detail.body).not.toHaveProperty('resume_url');
    await read('/2').expect(404);
    const beforeDenials = dbCalls;
    for (const invalid of ['?page=0', '?limit=101', '?limit=1&limit=2', '?minScore=99&maxScore=98', '?unknown=1', '/0']) {
      await read(invalid).expect(400);
    }
    await read('/1', foreign).expect(403);
    active = false;
    await read().expect(403);
    active = true;
    expect(dbCalls).toBe(beforeDenials);

    scenario = 'bad-shape';
    await read().expect(503);
    scenario = 'error';
    const error = await read().expect(503);
    expect(error.text).not.toContain('private database diagnostic');
    await read('/1').expect(503);
    for (const failure of ['schema', 'membership-schema']) {
      scenario = failure;
      const incompatible = await read().expect(503);
      expect(incompatible.body.message).toContain('schema is incompatible');
      expect(incompatible.text).not.toContain('private database diagnostic');
    }
    scenario = 'permission';
    await read().expect(403);
    scenario = 'ok';
    vi.stubEnv('NODE_ENV', 'production');
    await read().expect(503);
  } finally {
    await app.close();
  }
});
