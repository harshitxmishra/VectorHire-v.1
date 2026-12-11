import { describe, expect, it, vi } from 'vitest';
import { buildEvidencePromptContext } from '@/lib/evidence/prompt-context';
import type { WorkspaceReadContext } from '../src/common/workspace-read-client';
import { EvidenceEvaluationRepository } from '../src/evidence-evaluation/evidence-evaluation.repository';
import { MINILM_MODEL, searchBody, storedEvidenceHit } from '../src/evidence-intelligence/evidence-intelligence.contract';
import { EvidenceIntelligenceRepository } from '../src/evidence-intelligence/evidence-intelligence.repository';
import { EvidenceIntelligenceService, repositoryQuestions } from '../src/evidence-intelligence/evidence-intelligence.service';

const context: WorkspaceReadContext = {
  access: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    email: 'recruiter@example.test',
    workspaceId: '11111111-1111-4111-8111-111111111111',
    workspaceName: 'Synthetic workspace',
    role: 'recruiter',
  },
  token: 'fixture-only',
};

const complete = {
  id: 'caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  candidate_id: 7,
  job_id: 11,
  source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  version_id: 'baaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source_type: 'resume' as const,
  source_ref: 'fixture:resume',
  source_revision: 'rev-1',
  chunk_index: 0,
  locator: null,
  body: 'Implemented PostgreSQL transaction handling.',
  observed_at: '2026-12-10T00:00:00Z',
  fresh_until: '2026-12-20T00:00:00Z',
  collection_status: 'complete' as const,
  score: null,
  lexical_rank: null,
  semantic_rank: null,
};
const partial = {
  ...complete,
  id: 'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source_ref: 'fixture:partial-resume',
  body: 'Reviewed PostgreSQL migrations.',
  collection_status: 'partial' as const,
};
const criterion = { key: 'database', label: 'Database', description: 'Database work', query: 'PostgreSQL' };

function fixture() {
  const repository = new EvidenceIntelligenceRepository();
  const evaluations = new EvidenceEvaluationRepository();
  const search = vi.spyOn(repository, 'search').mockResolvedValue([partial, complete]);
  vi.spyOn(repository, 'dossier').mockResolvedValue([partial, complete]);
  vi.spyOn(evaluations, 'rubric').mockResolvedValue({
    id: 'faaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    jobId: 11,
    jobRevision: 1,
    version: 1,
    criteria: [criterion],
  });
  return { service: new EvidenceIntelligenceService(repository, evaluations), search };
}

describe('Phase E evidence collection status', () => {
  it('passes a validated local query vector to hybrid retrieval and stops on provider failure', async () => {
    const { service, search } = fixture();
    const vector = [1, ...Array<number>(383).fill(0)];
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('VECTORHIRE_LOCAL_EMBEDDING_URL', 'http://127.0.0.1:8123/embed');
    const provider = vi.fn().mockResolvedValueOnce(Response.json({ model: MINILM_MODEL, vectors: [vector] }))
      .mockResolvedValueOnce(Response.json({ model: 'different-version', vectors: [vector] }));
    vi.stubGlobal('fetch', provider);
    try {
      const query = searchBody.parse({ query: 'PostgreSQL', mode: 'hybrid', model: MINILM_MODEL });
      await expect(service.search(context, query)).resolves.toMatchObject({ mode: 'hybrid', model: MINILM_MODEL });
      expect(search).toHaveBeenCalledWith(context, { ...query, queryEmbedding: vector });
      await expect(service.search(context, query)).rejects.toThrow('Local evidence embeddings are unavailable.');
      expect(search).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('grounds interview prompts in the exact repository commit and preserves partial status', () => {
    const revision = 'a'.repeat(40);
    const sourceCode = {
      ...complete, source_type: 'source_code' as const,
      source_ref: `https://github.com/example/project/blob/${revision}/src/db.ts`,
      source_revision: revision, locator: 'src/db.ts:L1-L4',
      body: 'The transaction helper commits the write after validation.',
    };
    const [prepared] = repositoryQuestions([sourceCode]);
    expect(prepared.citation).toMatchObject({ revision, locator: 'src/db.ts:L1-L4', sourceRef: sourceCode.source_ref, collectionStatus: 'complete' });
    expect(prepared.questions.length).toBeGreaterThan(0);
    expect(repositoryQuestions([{ ...sourceCode, source_revision: 'b'.repeat(40) }])).toEqual([]);
    const [partialPrompt] = repositoryQuestions([{ ...sourceCode, collection_status: 'partial' }]);
    expect(partialPrompt.citation.collectionStatus).toBe('partial');
  });

  it('requires valid collection status in stored retrieval results', () => {
    expect(storedEvidenceHit.safeParse(complete).success).toBe(true);
    expect(storedEvidenceHit.safeParse(partial).success).toBe(true);
    expect(storedEvidenceHit.safeParse({ ...complete, collection_status: undefined }).success).toBe(false);
    expect(storedEvidenceHit.safeParse({ ...complete, collection_status: 'unknown' }).success).toBe(false);
  });

  it('labels both partial and complete citations in search and dossiers', async () => {
    const { service } = fixture();
    const search = await service.search(context, { query: criterion.query, mode: 'lexical', limit: 2 });
    const dossier = await service.dossier(context, 7, 11, 2);
    for (const leads of [search.candidates[0].evidence, dossier.evidence]) {
      expect(leads.map(({ citation }) => citation.collectionStatus)).toEqual(['partial', 'complete']);
    }
  });

  it('uses a complete hit when an earlier ranked hit is partial', async () => {
    const { service } = fixture();
    const prepared = await service.prepare(context, 11, 7);
    expect(prepared.contextChunkIds).toEqual([complete.id]);
    expect(prepared.findings).toEqual([{
      criterionKey: criterion.key,
      citations: [{ chunkId: complete.id, quote: complete.body }],
    }]);
    expect(prepared.needsHumanReview).toBe(true);
  });

  it('leaves a partial-only criterion without citations or prompt context', async () => {
    const { service, search } = fixture();
    search.mockResolvedValue([partial]);
    const prepared = await service.prepare(context, 11, 7);
    expect(prepared.contextChunkIds).toEqual([]);
    expect(prepared.findings).toEqual([{ criterionKey: criterion.key, citations: [] }]);
    expect(prepared.budget).toMatchObject({
      quoteBytes: 0, contextBytes: buildEvidencePromptContext([]).bytesUsed, modelRequests: 0,
    });
  });

  it('compares findings only from current approved evaluations', async () => {
    const { service } = fixture();
    const rubricId = 'faaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const latest = vi.spyOn(service['evaluations'], 'latest').mockImplementation(async (_context, _jobId, candidateId) => {
      const current = candidateId !== 9;
      const state = candidateId === 7 ? 'approved' : candidateId === 8 ? 'pending_review' : 'approved';
      return {
        id: `${candidateId}`,
        jobId: 11,
        candidateId,
        rubricId,
        jobRevision: 1,
        candidateRevision: 1,
        version: 1,
        algorithmVersion: 'extractive-v1',
        state,
        current,
        createdAt: '2026-12-10T00:00:00Z',
        context: [{ chunkId: complete.id, versionId: complete.version_id, contentHash: 'a'.repeat(64) }],
        findings: [{ criterionKey: criterion.key, status: 'evidence_found', citations: [{ chunkId: complete.id, quote: complete.body }] }],
      } as never;
    });
    const result = await service.compare(context, 11, [7, 8, 9]);
    expect(result.candidates[0]).toMatchObject({ candidateId: 7, reviewStatus: 'approved' });
    expect(result.candidates[0].competencies[0].citations).toEqual([{ chunkId: complete.id, quote: complete.body }]);
    expect(result.candidates[1]).toMatchObject({ candidateId: 8, reviewStatus: 'pending_review', competencies: [] });
    expect(result.candidates[2]).toMatchObject({ candidateId: 9, reviewStatus: 'unavailable', competencies: [] });
    expect(latest).toHaveBeenCalledTimes(3);
  });
});
