import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthModule } from '../../src/auth/auth.module';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { EvidenceIntelligenceModule } from '../../src/evidence-intelligence/evidence-intelligence.module';
import type { EvidenceHit } from '../../src/evidence-intelligence/evidence-intelligence.contract';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const workspace = '11111111-1111-4111-8111-111111111111';
const foreignWorkspace = '22222222-2222-4222-8222-222222222222';
const session = 'Bearer evidence-fixture';
const complete: EvidenceHit = {
  id: 'caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  candidate_id: 7,
  job_id: 11,
  source_id: 'baaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  version_id: 'faaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source_type: 'resume',
  source_ref: 'fixture:resume',
  source_revision: 'r1',
  chunk_index: 0,
  locator: null,
  body: 'Implemented PostgreSQL transaction isolation.',
  collection_status: 'complete',
  observed_at: '2026-12-10T00:00:00Z',
  fresh_until: '2026-12-20T00:00:00Z',
  score: 0.1,
  lexical_rank: 2,
  semantic_rank: null,
};
const partial: EvidenceHit = {
  ...complete,
  id: 'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source_ref: 'fixture:partial',
  body: 'Documented PostgreSQL transaction behavior.',
  collection_status: 'partial',
  lexical_rank: 1,
};
const rubric = {
  id: 'eaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  jobId: 11,
  jobRevision: 1,
  version: 1,
  criteria: [{ key: 'sql', label: 'SQL', description: 'Database work', query: 'PostgreSQL' }],
};
const intelligence = '/api/v1/evidence-intelligence';
const evaluations = '/api/v1/evidence-evaluations';
const subject = '/jobs/11/candidates/7';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Phase E Nest HTTP integration', () => {
  it('uses workspace auth, retains partial leads and submits extractive evaluations through the versioned APIs', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_HTTP', 'false');
    vi.stubEnv('VECTORHIRE_LOCAL_EVIDENCE_INGESTION', 'false');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-publishable');

    const submit = vi.fn((args: Record<string, unknown>) => {
      const context = args.p_context as string[];
      const findings = args.p_findings as { criterionKey: string; citations: { chunkId: string; quote: string }[] }[];
      if (context.includes(partial.id) || findings.some(({ citations }) =>
        citations.some(({ quote }) => quote !== complete.body))) {
        return Response.json({ code: '22023', message: 'Synthetic citation rejection' }, { status: 400 });
      }
      return Response.json({
        id: '7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        jobId: args.p_job_id, candidateId: args.p_candidate_id, rubricId: args.p_rubric_id,
        jobRevision: 1, candidateRevision: 1, version: 1, algorithmVersion: 'extractive-v1',
        state: 'pending_review', current: true, createdAt: '2026-12-10T00:00:00Z',
        context: context.map((chunkId) => ({ chunkId, versionId: complete.version_id, contentHash: 'a'.repeat(64) })),
        findings: findings.map((finding) => ({
          ...finding, status: finding.citations.length ? 'evidence_found' : 'missing_evidence',
        })),
      });
    });

    const rpc = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input));
      expect(url.origin).toBe('http://127.0.0.1:54321');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe(session);
      expect(headers.get('apikey')).toBe('fixture-publishable');
      if (url.pathname === '/auth/v1/user') return Response.json({ id: user, email: 'fixture@example.test' });
      if (url.pathname === '/rest/v1/workspace_memberships') {
        return Response.json([{ workspace_id: workspace, role: 'recruiter', workspace: { name: 'Fixture' } }]
          .filter((row) => url.searchParams.get('workspace_id') === 'eq.' + row.workspace_id));
      }
      expect(headers.get('x-workspace-id')).toBe(workspace);
      const args = JSON.parse(String(init?.body));
      switch (url.pathname) {
        case '/rest/v1/rpc/phase_e_candidate_evidence_v1':
          return args.p_candidate === 7 ? Response.json([partial, complete])
            : Response.json({ code: 'P0002', message: 'Synthetic missing subject' }, { status: 404 });
        case '/rest/v1/rpc/job_evidence_rubric_v1':
          expect(args).toEqual({ p_job_id: 11, p_criteria: null });
          return Response.json(rubric);
        case '/rest/v1/rpc/phase_e_retrieve_v1':
          expect(args).toMatchObject({ p_job: 11, p_mode: 'lexical', p_query: 'PostgreSQL', p_limit: 3 });
          return Response.json(args.p_candidate === 7 ? [partial, complete] : [{ ...partial, candidate_id: 8 }]);
        case '/rest/v1/rpc/record_evidence_evaluation_v1':
          return submit(args);
        default:
          throw new Error('Unexpected fixture RPC: ' + url.pathname);
      }
    });
    vi.stubGlobal('fetch', rpc);

    const module = await Test.createTestingModule({
      imports: [AuthModule, EvidenceIntelligenceModule],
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
      const authenticated = (test: request.Test) => test.set('Authorization', session).set('x-workspace-id', workspace);
      const dossier = await authenticated(api.get(intelligence + '/candidates/7/dossier')).expect(200);
      expect(dossier.body.evidence.map((lead: { citation: { collectionStatus: string } }) =>
        lead.citation.collectionStatus)).toEqual(['partial', 'complete']);
      expect(dossier.headers['cache-control']).toBe('private, no-store');
      await api.get(intelligence + '/candidates/7/dossier')
        .set('Authorization', session).set('x-workspace-id', foreignWorkspace).expect(403);
      await authenticated(api.get(intelligence + '/candidates/9/dossier')).expect(404);
      await authenticated(api.post(intelligence + '/fixtures')).send({}).expect(503);

      const prepare = (path: string) => authenticated(api.post(intelligence + path + '/prepare-evaluation'));
      const prepared = (await prepare(subject).expect(201)).body;
      expect(prepared).toMatchObject({
        rubricId: rubric.id, contextChunkIds: [complete.id], needsHumanReview: true,
        findings: [{ criterionKey: 'sql', citations: [{ chunkId: complete.id, quote: complete.body }] }],
      });
      const payload = { rubricId: prepared.rubricId, contextChunkIds: prepared.contextChunkIds, findings: prepared.findings };
      const create = () => authenticated(api.post(evaluations + subject));
      await api.post(evaluations + subject)
        .set('Cookie', 'sb-access-token=evidence-fixture').set('x-workspace-id', workspace).send(payload).expect(401);
      await create().send({ ...payload, score: 100 }).expect(400);
      expect(submit).not.toHaveBeenCalled();
      await create().send(payload).expect(201).expect(({ body }) => {
        expect(body).toMatchObject({ state: 'pending_review', findings: [{ status: 'evidence_found' }] });
      });
      expect(submit).toHaveBeenCalledWith({
        p_job_id: 11, p_candidate_id: 7, p_rubric_id: rubric.id, p_context: [complete.id], p_findings: prepared.findings,
      });
      await create().send({
        ...payload, contextChunkIds: [partial.id],
        findings: [{ criterionKey: 'sql', citations: [{ chunkId: partial.id, quote: partial.body }] }],
      }).expect(400);
      await create().send({
        ...payload, findings: [{ criterionKey: 'sql', citations: [{ chunkId: complete.id, quote: 'Invented PostgreSQL claim.' }] }],
      }).expect(400);

      const missingSubject = '/jobs/11/candidates/8';
      const missing = (await prepare(missingSubject).expect(201)).body;
      expect(missing).toMatchObject({ contextChunkIds: [], findings: [{ criterionKey: 'sql', citations: [] }] });
      await authenticated(api.post(evaluations + missingSubject)).send({
        rubricId: missing.rubricId, contextChunkIds: missing.contextChunkIds, findings: missing.findings,
      }).expect(201).expect(({ body }) => {
        expect(body).toMatchObject({ state: 'pending_review', findings: [{ status: 'missing_evidence' }] });
      });

      vi.stubEnv('NODE_ENV', 'production');
      const callsBefore = submit.mock.calls.length;
      await authenticated(api.post(evaluations + subject)).send(payload).expect(503);
      await authenticated(api.get(intelligence + '/candidates/7/dossier')).expect(503);
      expect(submit).toHaveBeenCalledTimes(callsBefore);
    } finally {
      await app.close();
    }
  }, 15_000);
});
