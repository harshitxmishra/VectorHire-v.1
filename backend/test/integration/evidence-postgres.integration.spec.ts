import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { normalizeEvidenceSource } from '@/lib/evidence/source-normalization';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthModule } from '../../src/auth/auth.module';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { EvidenceIntelligenceModule } from '../../src/evidence-intelligence/evidence-intelligence.module';
import { processOneEvidenceJob } from '../../src/async-jobs/evidence-job.worker';
import * as collector from '@/lib/services/repo-interrogator';
import * as embeddings from '../../src/evidence-intelligence/local-embedding';
import { randomUUID } from 'node:crypto';
import { RecruitmentWritesModule } from '../../src/recruitment-writes/recruitment-writes.module';
import { CandidateReadController } from '../../src/candidates/candidate-read.controller';
import { CandidateReadRepository } from '../../src/candidates/candidate-read.repository';

type FixtureDb = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};
type Fixture = {
  db: FixtureDb;
  role(role: string, user: string, workspace: string, action: () => Promise<void>): Promise<void>;
  userA: string;
  userB: string;
  workspaceA: string;
  workspaceB: string;
};

const requireFixture = createRequire(import.meta.url);
const toolsPath = process.env.VECTORHIRE_PHASE_E_SQL_TOOLS;

type Binding = readonly [parameter: string, cast?: string];
const rpcBindings: Record<string, readonly Binding[]> = {
  recruitment_write_v1: [['op'], ['request_id'], ['target'], ['expected_version'], ['payload', 'jsonb']],
  candidate_directory_v1: [['p_search'], ['p_status'], ['p_college'], ['p_min_score'], ['p_max_score'], ['p_sort'], ['p_direction'], ['p_page'], ['p_limit']],
  phase_e_ingest_v1: [
    ['p_candidate'], ['p_job'], ['p_source_type'], ['p_source_key'], ['p_source_ref'], ['p_revision'],
    ['p_observed_at'], ['p_fresh_until'], ['p_chunks', 'jsonb'], ['p_model'],
  ],
  phase_e_invalidate_embedding_v1: [['p_chunk'], ['p_model']],
  phase_e_missing_embeddings_v1: [['p_candidate'], ['p_job'], ['p_digests', 'jsonb']],
  phase_e_candidate_evidence_v1: [['p_candidate'], ['p_job'], ['p_limit']],
  phase_e_retrieve_v1: [
    ['p_query'], ['p_candidate'], ['p_job'], ['p_source_types'], ['p_mode'], ['p_model'], ['p_query_embedding'], ['p_limit'],
  ],
  job_evidence_rubric_v1: [['p_job_id'], ['p_criteria', 'jsonb']],
  record_evidence_evaluation_v1: [
    ['p_job_id'], ['p_candidate_id'], ['p_rubric_id'], ['p_context'], ['p_findings', 'jsonb'],
  ],
  read_evidence_evaluation_v1: [['p_evaluation_id'], ['p_job_id'], ['p_candidate_id']],
  review_evidence_evaluation_v1: [['p_evaluation_id'], ['p_decision']],
};
rpcBindings.phase_e_ingest_indexed_v1 = rpcBindings.phase_e_ingest_v1;

function connectFixtureDatabase({ db, role, userA, userB }: Fixture) {
  const nativeFetch = fetch;
  const embeddingEndpoint = process.env.VECTORHIRE_LOCAL_EMBEDDING_URL;
  const users: Record<string, string> = { 'Bearer pg-a': userA, 'Bearer pg-b': userB };
  // Role and JWT context must stay together on the one isolated connection.
  let queue: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input));
    if (embeddingEndpoint && url.href === embeddingEndpoint) return nativeFetch(input, init);
    const headers = new Headers(init?.headers);
    expect(url.origin).toBe('http://127.0.0.1:54321');
    expect(headers.get('apikey')).toBe('phase-e-fixture-key');
    const user = users[headers.get('authorization') ?? ''];
    if (!user) return Promise.resolve(Response.json({ message: 'Unknown fixture token' }, { status: 401 }));
    if (url.pathname === '/auth/v1/user') return Promise.resolve(Response.json({ id: user, email: 'fixture@example.test' }));

    const result = queue.then(async () => {
      if (url.pathname === '/rest/v1/workspace_memberships') {
        const desired = url.searchParams.get('workspace_id')?.slice(3) ?? null;
        return Response.json((await db.query(
          "select m.workspace_id,m.role,jsonb_build_object('name',w.name) as workspace " +
          "from public.workspace_memberships m join public.workspaces w on w.id=m.workspace_id " +
          "where m.user_id=$1 and m.status='active' and w.status='active' and ($2::uuid is null or w.id=$2)",
          [user, desired],
        )).rows);
      }
      const name = url.pathname.replace(/^\/rest\/v1\/rpc\//, '');
      if (!Object.hasOwn(rpcBindings, name)) throw new Error('Unexpected fixture endpoint: ' + url.pathname);
      const args = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const bindings = rpcBindings[name];
      expect(Object.keys(args).sort()).toEqual(bindings.map(([key]) => key).sort());
      const values = bindings.map(([key, cast]) => cast === 'jsonb' && args[key] !== null
        ? JSON.stringify(args[key]) : args[key]);
      const parameters = bindings.map(([, cast], index) => '$' + (index + 1) + (cast ? '::' + cast : ''));
      let payload: unknown;
      try {
        await role('authenticated', user, headers.get('x-workspace-id') ?? '', async () => {
          payload = (await db.query('select public.' + name + '(' + parameters.join(',') + ') as result', values)).rows[0].result;
        });
        return Response.json(payload);
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || typeof error.code !== 'string') throw error;
        const status: Record<string, number> = { '42501': 403, P0002: 404, '22023': 400, '40001': 409, '23505': 409 };
        return Response.json({ code: error.code, message: 'Fixture database declined the operation' },
          { status: status[error.code] ?? 500 });
      }
    });
    queue = result.catch(() => undefined);
    return result;
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.skipIf(!toolsPath)('Phase E database-backed Nest integration', () => {
  it('ingests local VectorHire source and enforces real database state through retrieval, submission and review', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_HTTP', 'false');
    vi.stubEnv('VECTORHIRE_LOCAL_EVIDENCE_INGESTION', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'phase-e-fixture-key');

    // Use only an allowlisted first-party file and the existing local Git object.
    const path = 'lib/workspaces/access.ts';
    const revision = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' }).trim();
    const content = execFileSync('git', ['show', revision + ':' + path], { encoding: 'utf8' });
    const observedAt = new Date();
    const { rehearseWorkspace } = requireFixture('../../../scripts/check-workspace-tenant-enforcement.cjs') as {
      rehearseWorkspace(path: string, args: string[], verify: (fixture: Fixture) => Promise<void>): Promise<void>;
    };
    await rehearseWorkspace(toolsPath!, ['--phase-e', '--contained-baseline'], async (fixture) => {
      connectFixtureDatabase(fixture);
      const module = await Test.createTestingModule({
        imports: [AuthModule, EvidenceIntelligenceModule, RecruitmentWritesModule],
        controllers: [CandidateReadController],
        providers: [
          CandidateReadRepository,
          { provide: APP_GUARD, useClass: SupabaseAuthGuard },
          { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        ],
      }).compile();
      const app = module.createNestApplication();
      app.setGlobalPrefix('api/v1');
      try {
        await app.listen(0, '127.0.0.1');
        const api = request(app.getHttpServer());
        const a = (test: request.Test) => test.set('Authorization', 'Bearer pg-a').set('x-workspace-id', fixture.workspaceA);
        const b = (test: request.Test) => test.set('Authorization', 'Bearer pg-b').set('x-workspace-id', fixture.workspaceB);
        const intelligence = '/api/v1/evidence-intelligence';
        const evaluations = '/api/v1/evidence-evaluations';
        const source = {
          sourceType: 'source_code', owner: 'harshitxmishra', repository: 'VectorHire-v.1', path, commitSha: revision,
          collectionStatus: 'complete', visibility: 'public', content, observedAt: observedAt.toISOString(),
        };
        const intake = (body: unknown) => a(api.post(intelligence + '/fixtures')).send(body);
        const vector = [1, ...Array<number>(767).fill(0)];
        const model = 'fixture-hash-768-v1';
        const ingestion = { candidateId: 1, jobId: 1, source, embeddings: {
          model, vectors: normalizeEvidenceSource(source).chunks.map(() => vector),
        } };
        const ingested = await intake(ingestion).expect(201);
        expect(ingested.body).toMatchObject({ current: true, created: true });
        const found = await a(api.get(intelligence + '/candidates/1/dossier?jobId=1')).expect(200);
        const lead = found.body.evidence.find((hit: { citation: { sourceType: string; revision: string } }) =>
          hit.citation.sourceType === 'source_code' && hit.citation.revision === revision);
        expect(lead.citation).toMatchObject({
          revision, collectionStatus: 'complete',
          sourceRef: 'https://github.com/harshitxmishra/vectorhire-v.1/blob/' + revision + '/' + path,
        });
        expect(lead.citation.locator).toMatch(/^lib\/workspaces\/access\.ts:L\d+-L\d+$/);
        const semantic = () => a(api.post(intelligence + '/search')).send({
          query: 'recruitment', candidateId: 1, jobId: 1, sourceTypes: ['source_code'],
          mode: 'semantic', model, queryEmbedding: vector,
        });
        const hasLead = (response: request.Response) => response.body.candidates.some((group: {
          evidence: Array<{ citation: { chunkId: string } }>;
        }) => group.evidence.some((hit) => hit.citation.chunkId === lead.citation.chunkId));
        expect(hasLead(await semantic().expect(201))).toBe(true);
        if (process.env.VECTORHIRE_LOCAL_EMBEDDING_URL) {
          const providerCalls = () => vi.mocked(fetch).mock.calls.filter(([input]) =>
            String(input) === process.env.VECTORHIRE_LOCAL_EMBEDDING_URL).length;
          const initialCalls = providerCalls();
          await intake({ candidateId: 1, jobId: 1, source, generateEmbeddings: true }).expect(201)
            .expect(({ body }) => expect(body.created).toBe(false));
          expect(providerCalls()).toBe(initialCalls + 1);
          await intake({ candidateId: 1, jobId: 1, source, generateEmbeddings: true }).expect(201);
          expect(providerCalls()).toBe(initialCalls + 1);
          await a(api.post(intelligence + '/fixtures/embeddings/invalidate')).send({
            chunkId: lead.citation.chunkId, model: 'minilm-l6-v2-offline-v1',
          }).expect(201).expect({ invalidated: true });
          await intake({ candidateId: 1, jobId: 1, source, generateEmbeddings: true }).expect(201);
          expect(providerCalls()).toBe(initialCalls + 2);
          const hybrid = await a(api.post(intelligence + '/search')).send({
            query: 'recruitment', candidateId: 1, jobId: 1, sourceTypes: ['source_code'],
            mode: 'hybrid', model: 'minilm-l6-v2-offline-v1',
          }).expect(201);
          expect(hybrid.body.candidates[0].evidence.some((hit: { retrieval: { semanticRank: number | null } }) =>
            hit.retrieval.semanticRank !== null)).toBe(true);
          await intake({
            candidateId: 1, jobId: 1, generateEmbeddings: true,
            source: { sourceType: 'resume', sourceKey: 'fixture:resume-local', sourceRevision: 'fixture:rev-1',
              observedAt: observedAt.toISOString(), content: 'Implemented workspace access controls and recruitment workflows.' },
          }).expect(201);
          const endpoint = process.env.VECTORHIRE_LOCAL_EMBEDDING_URL;
          vi.stubEnv('VECTORHIRE_LOCAL_EMBEDDING_URL', '');
          try {
            await intake({
              candidateId: 1, jobId: 1, generateEmbeddings: true,
              source: { sourceType: 'resume', sourceKey: 'fixture:resume-local', sourceRevision: 'fixture:rev-2',
                observedAt: new Date(observedAt.getTime() + 1000).toISOString(), content: 'This replacement must never be persisted.' },
            }).expect(503);
            await a(api.get(intelligence + '/candidates/1/dossier?jobId=1')).expect(200)
              .expect(({ body }) => expect(body.evidence.some((hit: { citation: { revision: string } }) =>
                hit.citation.revision === 'fixture:rev-1')).toBe(true));
          } finally {
            vi.stubEnv('VECTORHIRE_LOCAL_EMBEDDING_URL', endpoint);
          }
        }
        await a(api.post(intelligence + '/fixtures/embeddings/invalidate')).send({ chunkId: lead.citation.chunkId, model })
          .expect(201).expect({ invalidated: true });
        expect(hasLead(await semantic().expect(201))).toBe(false);
        await intake(ingestion).expect(201).expect(({ body }) => expect(body.created).toBe(false));
        expect(hasLead(await semantic().expect(201))).toBe(true);

        const criteria = [{ key: 'access', label: 'Access controls', description: 'Workspace permission definitions', query: 'recruitment' }];
        const rubric = await a(api.post(evaluations + '/jobs/1/rubric')).send({ criteria }).expect(201);
        const subject = '/jobs/1/candidates/1';
        const prepared = await a(api.post(intelligence + subject + '/prepare-evaluation')).expect(201);
        expect(prepared.body.rubricId).toBe(rubric.body.id);
        const [citation] = prepared.body.findings[0].citations;
        expect(ingested.body.chunk_ids).toContain(citation.chunkId);
        expect(content).toContain(citation.quote);
        const payload = {
          rubricId: prepared.body.rubricId,
          contextChunkIds: prepared.body.contextChunkIds,
          findings: prepared.body.findings,
        };
        const create = () => a(api.post(evaluations + subject));
        const makeCitation = (chunkId: string, quote: string) => ({
          rubricId: rubric.body.id, contextChunkIds: [chunkId],
          findings: [{ criterionKey: 'access', citations: [{ chunkId, quote }] }],
        });
        const partial = found.body.evidence.find((hit: { citation: { collectionStatus: string } }) =>
          hit.citation.collectionStatus === 'partial');
        await create().send(makeCitation(partial.citation.chunkId, partial.excerpt)).expect(400);
        await create().send(makeCitation(citation.chunkId, 'Fabricated authorization implementation.')).expect(400);
        await b(api.get(intelligence + '/candidates/1/dossier?jobId=1')).expect(404);
        await b(api.post(evaluations + subject)).send(payload).expect(404);

        const pending = await create().send(payload).expect(201);
        expect(pending.body).toMatchObject({
          jobId: 1, candidateId: 1, state: 'pending_review', current: true,
          findings: [{ criterionKey: 'access', status: 'evidence_found', citations: [citation] }],
        });
        const byId = evaluations + '/' + pending.body.id;
        await b(api.get(byId)).expect(404);
        await a(api.post(byId + '/reviews')).send({ decision: 'approve' }).expect(201)
          .expect(({ body }) => expect(body).toMatchObject({ state: 'approved', current: true }));
        await a(api.get(intelligence + subject + '/match')).expect(200)
          .expect(({ body }) => expect(body.candidates[0]).toMatchObject({ candidateId: 1, reviewStatus: 'approved' }));
        await b(api.get(intelligence + subject + '/match')).expect(404);
        await a(api.post(intelligence + '/candidates/1/interview-questions')).send({ jobId: 1, focus: 'recruitment' }).expect(201)
          .expect(({ body }) => expect(body.repository[0].citation.revision).toBe(revision));

        const body = 'Local synthetic evidence about secure recruitment decisions.';
        const localSource = { sourceType: 'recruiter_notes', sourceKey: 'fixture:stale-review', content: body };
        const first = await intake({
          candidateId: 1, jobId: 1,
          source: { ...localSource, sourceRevision: 'first',
            observedAt: new Date(observedAt.getTime() - 60_000).toISOString() },
        }).expect(201);
        const oldChunk = first.body.chunk_ids[0];
        const oldEvaluation = await create().send(makeCitation(oldChunk, body)).expect(201);
        await intake({
          candidateId: 1, jobId: 1,
          source: { ...localSource, sourceRevision: 'replacement', observedAt: observedAt.toISOString(),
            content: 'Replacement synthetic evidence about recruitment revisions.' },
        }).expect(201);
        const old = evaluations + '/' + oldEvaluation.body.id;
        await a(api.get(old)).expect(200).expect(({ body }) => expect(body.current).toBe(false));
        await a(api.post(old + '/reviews')).send({ decision: 'approve' }).expect(409);
        await create().send(makeCitation(oldChunk, body)).expect(404);

        // Exercise the actual durable TypeScript worker against the same isolated
        // PostgreSQL state. Only public-source collection and inference are faked.
        const workerPath = 'lib/workspaces/legacy-operations.ts';
        const workerContent = execFileSync('git', ['show', revision + ':' + workerPath], { encoding: 'utf8' });
        const sourceSpy = vi.spyOn(collector, 'read_file_chunk').mockResolvedValue({ content: workerContent } as never);
        const embedSpy = vi.spyOn(embeddings, 'embedLocally');
        if (!process.env.VECTORHIRE_LOCAL_EMBEDDING_URL) {
          embedSpy.mockImplementation(async (inputs) => inputs.map(() => [1, ...Array<number>(383).fill(0)]));
        }
        let queued: any;
        const requestId = randomUUID();
        const queueInput = { sourceType: 'source_code', owner: 'harshitxmishra', repository: 'VectorHire-v.1',
          path: workerPath, commitSha: revision, firstLine: 1 };
        const submit = async () => {
          await fixture.role('authenticated', fixture.userA, fixture.workspaceA, async () => {
            queued = (await fixture.db.query('select public.enqueue_evidence_ingestion_v1($1,1,1,$2::jsonb) as result',
              [requestId, JSON.stringify(queueInput)])).rows[0].result;
          });
        };
        const workerBindings: Record<string, readonly Binding[]> = {
          claim_async_job_v1: [['p_kind']], load_evidence_ingestion_v1: [['p_id'], ['p_lease']],
          heartbeat_evidence_ingestion_v1: [['p_id'], ['p_lease']],
          missing_evidence_job_embeddings_v1: [['p_id'], ['p_lease'], ['p_digests', 'jsonb']],
          complete_evidence_ingestion_v1: [['p_id'], ['p_lease'], ['p_source_ref'], ['p_revision'], ['p_observed_at'], ['p_fresh_until'], ['p_chunks', 'jsonb'], ['p_model']],
          fail_evidence_ingestion_v1: [['p_id'], ['p_lease'], ['p_failure'], ['p_retryable']],
        };
        const workerRpc = async (name: string, args: Record<string, unknown>) => {
          const bindings = workerBindings[name];
          if (!bindings) throw new Error('Unexpected worker RPC');
          let data: unknown;
          await fixture.role('service_role', null as unknown as string, fixture.workspaceA, async () => {
            data = (await fixture.db.query('select public.' + name + '(' + bindings.map(([, cast], i) => '$' + (i + 1) + (cast ? '::' + cast : '')).join(',') + ') as result',
              bindings.map(([key, cast]) => cast ? JSON.stringify(args[key]) : args[key]))).rows[0].result;
          });
          return { data, error: null };
        };
        try {
          await submit(); const originalId = queued.id;
          await submit(); expect(queued.id).toBe(originalId);
          expect(await processOneEvidenceJob(workerRpc)).toBe(originalId);
          expect(embedSpy).toHaveBeenCalledTimes(1);
          await a(api.get(intelligence + '/candidates/1/dossier?jobId=1')).expect(200)
            .expect(({ body }) => expect(body.evidence.some((hit: any) => hit.citation.sourceRef.endsWith(workerPath))).toBe(true));
          await fixture.role('authenticated', fixture.userA, fixture.workspaceA, async () => {
            const status: any = (await fixture.db.query('select public.get_async_job_v1($1) as result', [originalId])).rows[0].result;
            expect(status.state).toBe('succeeded'); expect(status.result.current).toBe(true);
          });
          expect(await processOneEvidenceJob(workerRpc)).toBeNull();
          expect(embedSpy).toHaveBeenCalledTimes(1);
          await fixture.role('authenticated', fixture.userA, fixture.workspaceA, async () => {
            queued = (await fixture.db.query('select public.enqueue_evidence_ingestion_v1($1,1,1,$2::jsonb) as result',
              [randomUUID(), JSON.stringify(queueInput)])).rows[0].result;
          });
          expect(await processOneEvidenceJob(workerRpc)).toBe(queued.id);
          expect(embedSpy).toHaveBeenCalledTimes(1); // Unchanged evidence reuses persisted MiniLM vectors.
        } finally { sourceSpy.mockRestore(); embedSpy.mockRestore(); }

        // One real HTTP/database journey starting with newly written records.
        // Fixture Auth/Data API transport is used; no hosted service is contacted.
        const writes = '/api/v1/recruitment-writes';
        const newCandidate = { requestId: randomUUID(), candidate: { full_name: 'Synthetic Journey A', email: 'journey-a@example.test' } };
        const createdCandidate = await a(api.post(writes + '/candidates')).send(newCandidate).expect(201);
        await a(api.post(writes + '/candidates')).send(newCandidate).expect(201)
          .expect(({ body }) => expect(body.id).toBe(createdCandidate.body.id));
        await a(api.post(writes + '/datasets/import')).send({ requestId: randomUUID(), datasetName: 'Synthetic journey',
          rows: [{ full_name: 'Synthetic Journey B', email: 'journey-b@example.test' }] }).expect(201);
        const directory = await a(api.get('/api/v1/candidate-directory?search=Synthetic%20Journey&limit=2')).expect(200);
        expect(directory.body.total).toBe(2);
        const ids = directory.body.candidates.map((row: any) => row.id);
        const foreignDirectory = await b(api.get('/api/v1/candidate-directory?search=Synthetic%20Journey&limit=2')).expect(200);
        expect(foreignDirectory.body.total).toBe(0);
        const createdJob = await a(api.post(writes + '/jobs')).send({ requestId: randomUUID(),
          job: { title: 'Synthetic PostgreSQL role', requirements: 'Implement PostgreSQL transaction controls.' } }).expect(201);
        const createdJobId = createdJob.body.id;
        await a(api.post(evaluations + `/jobs/${createdJobId}/rubric`)).send({ criteria: [
          { key: 'postgres', label: 'PostgreSQL', description: 'Transaction implementation', query: 'PostgreSQL' },
        ] }).expect(201);
        for (const candidateId of ids) {
          await intake({ candidateId, jobId: createdJobId,
            source: { sourceType: 'resume', sourceKey: `synthetic:journey-${candidateId}`, sourceRevision: 'fixture:1',
              observedAt: new Date().toISOString(), content: 'Implemented PostgreSQL transactions with explicit rollback and ownership checks.' },
          }).expect(201);
          const path = intelligence + `/jobs/${createdJobId}/candidates/${candidateId}`;
          const prepared = await a(api.post(path + '/prepare-evaluation')).expect(201);
          expect(prepared.body.contextChunkIds.length).toBeGreaterThan(0);
          const submitted = await a(api.post(evaluations + `/jobs/${createdJobId}/candidates/${candidateId}`))
            .send({ rubricId: prepared.body.rubricId, contextChunkIds: prepared.body.contextChunkIds, findings: prepared.body.findings }).expect(201);
          await a(api.post(evaluations + '/' + submitted.body.id + '/reviews')).send({ decision: 'approve' }).expect(201);
        }
        await a(api.post(intelligence + `/jobs/${createdJobId}/comparison`)).send({ candidateIds: ids }).expect(201)
          .expect(({ body }) => expect(body.candidates.map((row: any) => row.reviewStatus)).toEqual(['approved', 'approved']));
        await b(api.post(intelligence + `/jobs/${createdJobId}/comparison`)).send({ candidateIds: ids }).expect(404);
      } finally {
        await app.close();
      }
    });
  }, 60_000);
});
