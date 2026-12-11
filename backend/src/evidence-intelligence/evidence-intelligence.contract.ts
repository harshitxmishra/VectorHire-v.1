import { z } from 'zod';

export const EVIDENCE_TYPES = ['resume', 'github_repository', 'source_code', 'assessment', 'interview', 'recruiter_notes'] as const;
export const MINILM_MODEL = 'minilm-l6-v2-offline-v1';
export const evidenceModel = z.enum([MINILM_MODEL, 'fixture-hash-768-v1', 'fixture-hash-768-v2']);
export const entityId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const pathId = z.string().regex(/^[1-9][0-9]{0,15}$/).transform(Number).pipe(entityId);
export const limitQuery = z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.number().int().min(1).max(30));

export const storedEvidenceHit = z.object({
  id: z.uuid(),
  candidate_id: entityId,
  job_id: entityId.nullable(),
  source_id: z.uuid(),
  version_id: z.uuid(),
  source_type: z.enum(EVIDENCE_TYPES),
  source_ref: z.string(),
  source_revision: z.string(),
  chunk_index: z.number().int().nonnegative(),
  locator: z.string().nullable(),
  body: z.string(),
  collection_status: z.enum(['complete', 'partial']),
  observed_at: z.string(),
  fresh_until: z.string(),
  score: z.number().finite().nullable(),
  lexical_rank: z.number().int().positive().nullable(),
  semantic_rank: z.number().int().positive().nullable(),
});

export type EvidenceHit = z.infer<typeof storedEvidenceHit>;

const embedding = z.array(z.number().finite().min(-10).max(10)).min(384).max(768);
export const searchBody = z.object({
  query: z.string().trim().min(2).max(1000),
  candidateId: entityId.optional(),
  jobId: entityId.optional(),
  sourceTypes: z.array(z.enum(EVIDENCE_TYPES)).min(1).max(EVIDENCE_TYPES.length).optional(),
  mode: z.enum(['lexical', 'semantic', 'hybrid']).default('lexical'),
  model: evidenceModel.optional(),
  queryEmbedding: embedding.optional(),
  limit: z.number().int().min(1).max(30).default(12),
}).strict().refine(({ mode, model, queryEmbedding }) => {
  if (mode === 'lexical') return model === undefined && queryEmbedding === undefined;
  if (!queryEmbedding) return model === MINILM_MODEL;
  return !!model && !!queryEmbedding && queryEmbedding.length === (model === MINILM_MODEL ? 384 : 768)
    && queryEmbedding.some((value) => value !== 0);
});

export type EvidenceSearch = z.infer<typeof searchBody>;

export function storageVector(vector: number[], model: string): number[] {
  return model === MINILM_MODEL ? [...vector, ...Array<number>(384).fill(0)] : vector;
}

export function cite(hit: EvidenceHit) {
  return {
    chunkId: hit.id,
    versionId: hit.version_id,
    sourceId: hit.source_id,
    sourceType: hit.source_type,
    sourceRef: hit.source_ref,
    revision: hit.source_revision,
    collectionStatus: hit.collection_status,
    locator: hit.locator,
    observedAt: hit.observed_at,
    freshUntil: hit.fresh_until,
  };
}
