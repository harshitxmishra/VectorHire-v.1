import { describe, expect, it, vi } from 'vitest';
import { buildEvidencePromptContext } from '@/lib/evidence/prompt-context';
import type { WorkspaceReadContext } from '../src/common/workspace-read-client';
import { EvidenceEvaluationRepository } from '../src/evidence-evaluation/evidence-evaluation.repository';
import { storedEvidenceHit } from '../src/evidence-intelligence/evidence-intelligence.contract';
import { EvidenceIntelligenceRepository } from '../src/evidence-intelligence/evidence-intelligence.repository';
import { EvidenceIntelligenceService } from '../src/evidence-intelligence/evidence-intelligence.service';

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
});
