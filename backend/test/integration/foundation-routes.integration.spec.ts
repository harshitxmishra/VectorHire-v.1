import { afterEach, expect, it, vi } from 'vitest';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { SensitiveReadsModule } from '../../src/sensitive-reads/sensitive-reads.module';
import { RecruitmentWritesModule } from '../../src/recruitment-writes/recruitment-writes.module';
import { AsyncJobsModule } from '../../src/async-jobs/async-jobs.module';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(['local', 'hybrid'])('returns scoped CSV, durable mutation receipts and queued status in %s mode', async (mode) => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-client');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-server');
  const hybridHost = 'abcdefghijklmnopqrst.supabase.co';
  if (mode === 'hybrid') {
    vi.stubEnv('VECTORHIRE_HYBRID_STAGING', 'true');
    vi.stubEnv('VECTORHIRE_STAGING_PROJECT_REF', 'abcdefghijklmnopqrst');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://' + hybridHost);
    vi.stubEnv('SUPABASE_URL', 'https://' + hybridHost);
    vi.stubEnv('FRONTEND_URL', 'http://127.0.0.1:3000');
    vi.stubEnv('CI', ''); vi.stubEnv('VERCEL', '');
  }
  const subject = randomUUID();
  const workspace = randomUUID();
  const job = randomUUID();
  let workCalls = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const outbound = new Request(input, init);
    const url = new URL(outbound.url);
    expect(url.hostname).toBe(mode === 'hybrid' ? hybridHost : '127.0.0.1');
    expect(outbound.headers.get('apikey')).toBe('fixture-client');
    expect(outbound.headers.get('authorization')).toBe('Bearer synthetic');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: subject });
    if (url.pathname === '/rest/v1/workspace_memberships') return Response.json(
      url.searchParams.get('workspace_id') === 'eq.' + workspace
        ? [{ workspace_id: workspace, role: 'admin', workspace: { name: 'Fixture' } }] : [],
    );
    workCalls++;
    expect(outbound.headers.get('x-workspace-id')).toBe(workspace);
    if (url.pathname.endsWith('/t2c_export_candidates_v1')) return Response.json({
      rows: [{
        id: 8, full_name: '=SUM(1+1)', email: 'fixture@example.test', college: null, branch: null,
        recorded_pipeline_stage: 'Applied', validated_ai_score: null, resume_url: 'private-fixture-value',
      }], nextAfter: 8,
    });
    if (url.pathname.endsWith('/recruitment_write_v1')) return Response.json({ id: 12, record_version: 1 });
    if (url.pathname.endsWith('/enqueue_dataset_job_v1')) return Response.json({
      id: job, kind: 'dataset_import', state: 'queued', attempt: 0, failureCode: null, result: null,
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    });
    if (url.pathname.endsWith('/get_async_job_v1')) return Response.json(null);
    throw new Error('Unexpected synthetic request');
  }));
  const module = await Test.createTestingModule({
    imports: [SensitiveReadsModule, RecruitmentWritesModule, AsyncJobsModule],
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
    const signed = { Authorization: 'Bearer synthetic', 'x-workspace-id': workspace };
    const exportResult = await api.post('/api/v1/sensitive-reads/candidate-export?limit=1').set(signed).expect(200);
    expect(exportResult.headers['x-next-after']).toBe('8');
    expect(exportResult.headers['cache-control']).toBe('private, no-store');
    expect(exportResult.text).toContain("'=SUM");
    expect(exportResult.text).not.toContain('private-fixture-value');

    expect((await api.post('/api/v1/recruitment-writes/jobs').set(signed).send({
      requestId: randomUUID(), job: { title: 'Fixture job', requirements: 'Synthetic' },
    }).expect(201)).body).toEqual({ id: 12, record_version: 1 });
    const input = { datasetName: 'Fixture job', rows: [{ full_name: 'Synthetic', email: 'fixture@example.test' }] };
    const pending = await api.post('/api/v1/async-jobs/dataset-import').set(signed)
      .send({ idempotencyKey: randomUUID(), input }).expect(202);
    expect(pending.body).toMatchObject({ id: job, state: 'queued', result: null });
    await api.get('/api/v1/async-jobs/' + job).set(signed).expect(404);

    const beforeDenials = workCalls;
    await api.post('/api/v1/recruitment-writes/jobs').set('Cookie', 'sb-access-token=synthetic').expect(401);
    await api.post('/api/v1/async-jobs/dataset-import').set(signed).set('x-workspace-id', randomUUID()).expect(403);
    vi.stubEnv('NODE_ENV', 'production');
    await api.get('/api/v1/sensitive-reads/datasets').set(signed).expect(503);
    expect(workCalls).toBe(beforeDenials);
  } finally {
    await app.close();
  }
});
