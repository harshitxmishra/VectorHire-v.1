import { afterEach, expect, it, vi } from 'vitest';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { RecruitmentReadsModule } from '../../src/recruitment-reads/recruitment-reads.module';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('serves only bounded, projected workspace reads and preserves failure distinctions', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-client');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-server');

  const identity = '11111111-1111-4111-8111-111111111111';
  const workspace = '22222222-2222-4222-8222-222222222222';
  const foreign = '33333333-3333-4333-8333-333333333333';
  const job = { id: 1, title: 'Fixture job', created_at: '2026-01-01T00:00:00Z' };
  let membership = true;
  let reads = 0;
  let failure: 'none' | 'database' | 'shape' = 'none';

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    const url = new URL(outgoing.url);
    expect(url.hostname).toBe('127.0.0.1');
    expect(outgoing.headers.get('apikey')).toBe('fixture-client');
    expect(outgoing.headers.get('authorization')).toBe('Bearer synthetic-session');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: identity });
    if (url.pathname === '/rest/v1/workspace_memberships') {
      return Response.json(membership && url.searchParams.get('workspace_id') === 'eq.' + workspace
        ? [{ workspace_id: workspace, role: 'viewer', workspace: { name: 'Synthetic' } }] : []);
    }

    expect(outgoing.headers.get('x-workspace-id')).toBe(workspace);
    reads++;
    if (failure === 'database') return Response.json({ code: 'XX000', message: 'private provider error' }, { status: 500 });
    if (url.pathname === '/rest/v1/job_descriptions') {
      expect(url.searchParams.get('workspace_id')).toBe('eq.' + workspace);
      return Response.json(url.searchParams.get('id') === 'eq.1'
        ? [{ ...job, requirements: 'Synthetic requirements', archived_matches: 'private' }] : []);
    }
    if (url.pathname === '/rest/v1/rpc/recruitment_page_v1') {
      const params = await outgoing.json();
      if (params.p_candidate === 2) return Response.json({ code: 'P0002', message: 'foreign record' }, { status: 400 });
      if (failure === 'shape') return Response.json({ total: 2, rows: [] });
      if (params.p_resource === 'jobs') {
        return Response.json({ total: 1, rows: params.p_page === 1 ? [{ ...job, requirements: 'private on list' }] : [] });
      }
      if (params.p_resource === 'interviews') {
        expect(params.p_status).toBe('scheduled');
        return Response.json({ total: 1, rows: [{
          id: 7, candidate_id: 1, duration_minutes: 45, status: 'scheduled',
          scheduled_date: '2026-01-05T12:00:00Z', meet_link: 'private',
        }] });
      }
      return Response.json({ total: 0, rows: [] });
    }

    if (url.pathname === '/rest/v1/rpc/recruitment_overview_v1') return Response.json({
      candidates: {
        total: 1, hired: 0, shortlisted: 0, pending: 1, interview_stage: 0, assessment_stage: 0,
        assessment_completed_stage: 0, offer_stage: 0, validated: 0, average_score: null, average_cgpa: null,
        score_at_least_70: 0, score_at_least_80: 0, score_90: 0, score_80: 0, score_70: 0, score_below_70: 0,
      },
      interviews: { total: 0, upcoming: 0, next_seven_days: 0 }, jobs: 1, colleges: [],
    });
    throw new Error('Unexpected synthetic request');
  }));

  const module = await Test.createTestingModule({
    imports: [RecruitmentReadsModule],
    providers: [
      { provide: APP_GUARD, useClass: SupabaseAuthGuard },
      { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    ],
  }).compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  try {
    await app.listen(0, '127.0.0.1');
    const api = request(app.getHttpServer());
    const prefix = '/api/v1/recruitment-reads';
    const read = (suffix: string, selected = workspace) => api.get(prefix + suffix)
      .set('Authorization', 'Bearer synthetic-session').set('x-workspace-id', selected);

    await api.get(prefix + '/jobs').expect(401);
    const page = await read('/jobs?limit=1').expect(200);
    expect(page.headers['cache-control']).toBe('private, no-store');
    expect(page.body).toEqual({ rows: [job], total: 1, page: 1, limit: 1 });
    expect((await read('/jobs?page=2').expect(200)).body).toMatchObject({ total: 1, rows: [] });
    const detail = await read('/jobs/1').expect(200);
    expect(detail.body).toEqual({ ...job, requirements: 'Synthetic requirements', matchAvailability: 'versioned_results_required' });
    await read('/jobs/2').expect(404);
    const interviews = await read('/interviews?status=scheduled').expect(200);
    expect(interviews.body.rows[0]).toMatchObject({ candidate_id: 1, duration_minutes: 45 });
    expect(interviews.body.rows[0]).not.toHaveProperty('meet_link');
    expect((await read('/timeline?candidateId=1').expect(200)).body).toMatchObject({ total: 0, rows: [] });
    await read('/timeline?candidateId=2').expect(404);
    expect((await read('/overview').expect(200)).body.candidates).toMatchObject({ total: 1, average_score: null });

    const beforeDenials = reads;
    for (const input of ['/jobs?limit=0', '/jobs?page=1001', '/jobs?page=1&page=2', '/jobs/0',
      '/interviews?status=unknown', '/timeline?candidateId=0', '/overview?other=1']) await read(input).expect(400);
    await read('/interviews', foreign).expect(403);
    membership = false;
    await read('/overview').expect(403);
    membership = true;
    expect(reads).toBe(beforeDenials);

    failure = 'shape';
    await read('/jobs').expect(503);
    failure = 'database';
    const unavailable = await read('/overview').expect(503);
    expect(unavailable.text).not.toContain('private provider error');
    const beforeHold = reads;
    vi.stubEnv('NODE_ENV', 'production');
    await read('/jobs').expect(503);
    expect(reads).toBe(beforeHold);
  } finally {
    await app.close();
  }
});
