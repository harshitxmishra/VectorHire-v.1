import { z } from 'zod';
import { EVIDENCE_EVALUATION_LIMITS as limits } from '@/lib/evidence/evaluation';

export const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const pathId = z.string().regex(/^[1-9][0-9]{0,15}$/).transform(Number).pipe(positiveId);
const criterionKey = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
const criterion = z.strictObject({
  key: criterionKey,
  label: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(300),
  query: z.string().trim().min(1).max(160),
});
export const rubricCriteria = z.array(criterion).min(1).max(limits.criteria)
  .refine((items) => new Set(items.map(({ key }) => key)).size === items.length);
export const rubricSubmission = z.strictObject({ criteria: rubricCriteria });
const citation = z.strictObject({
  chunkId: z.uuid(),
  quote: z.string().trim().min(limits.quoteMinimum).max(limits.quoteMaximum)
    .refine((quote) => !/[\u0000-\u001f\u007f]/u.test(quote)),
});
const citations = z.array(citation).max(limits.citationsPerCriterion)
  .refine((items) => new Set(items.map(({ chunkId }) => chunkId)).size === items.length);
const finding = z.strictObject({ criterionKey, citations });

// Structured provider output may supply extracts and pinned IDs, with no
// generated score, verdict, executable instruction, or unsupported prose.
export const evaluationSubmission = z.strictObject({
  rubricId: z.uuid(),
  contextChunkIds: z.array(z.uuid()).max(limits.contextChunks),
  findings: z.array(finding).min(1).max(limits.criteria),
}).refine(({ contextChunkIds, findings }) => {
  const context = new Set(contextChunkIds);
  return context.size === contextChunkIds.length
    && new Set(findings.map(({ criterionKey: key }) => key)).size === findings.length
    && findings.every(({ citations: extracts }) => extracts.every(({ chunkId }) => context.has(chunkId)));
});

export const reviewSubmission = z.strictObject({ decision: z.enum(['approve', 'request_changes']) });

export const rubricResponse = z.strictObject({
  id: z.uuid(), jobId: positiveId, jobRevision: positiveId, version: positiveId, criteria: rubricCriteria,
});

export const evaluationResponse = z.strictObject({
  id: z.uuid(), jobId: positiveId, candidateId: positiveId, rubricId: z.uuid(), jobRevision: positiveId,
  candidateRevision: positiveId, version: positiveId, algorithmVersion: z.literal('extractive-v1'),
  state: z.enum(['pending_review', 'approved', 'request_changes']), current: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  context: z.array(z.strictObject({
    chunkId: z.uuid(), versionId: z.uuid(), contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })).max(limits.contextChunks),
  findings: z.array(finding.extend({ status: z.enum(['evidence_found', 'missing_evidence']) })).min(1).max(limits.criteria),
}).refine(({ context, findings }) => {
  const ids = new Set(context.map(({ chunkId }) => chunkId));
  return ids.size === context.length
    && new Set(findings.map(({ criterionKey: key }) => key)).size === findings.length
    && findings.every(({ citations: extracts, status }) => (status === 'evidence_found') === (extracts.length > 0)
      && extracts.every(({ chunkId }) => ids.has(chunkId)));
});
