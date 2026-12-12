import { z } from 'zod';

export const ASYNC_JOB_KINDS = ['dataset_import', 'assessment', 'outreach', 'calendar', 'offer', 'evidence_ingestion', 'document_cleanup'] as const;
export const ASYNC_JOB_STATES = [
  'queued', 'leased', 'dispatching', 'needs_reconciliation', 'provider_accepted', 'succeeded', 'failed', 'cancelled',
] as const;

const optionalText = z.string().trim().max(300).nullable().optional();
const optionalNumber = z.number().finite().nullable().optional();

export const datasetJobRequest = z.strictObject({
  idempotencyKey: z.string().uuid(),
  input: z.strictObject({
    datasetName: z.string().trim().min(1).max(160),
    rows: z.array(z.strictObject({
      full_name: z.string().trim().min(1).max(180),
      email: z.string().trim().email().max(254),
      college: optionalText,
      branch: optionalText,
      cgpa: optionalNumber,
      github: optionalText,
      test_code: optionalNumber,
      test_la: optionalNumber,
    })).min(1).max(500),
  }),
});

export const asyncJobStatus = z.strictObject({
  id: z.string().uuid(),
  kind: z.enum(ASYNC_JOB_KINDS),
  state: z.enum(ASYNC_JOB_STATES),
  attempt: z.number().int().min(0).max(3),
  failureCode: z.enum([
    'approval_unavailable', 'authorization_revoked', 'dataset_rejected', 'dispatch_interrupted',
    'provider_outcome_unknown', 'provider_rejected', 'retry_budget_exhausted', 'temporary_database_error',
    'source_unavailable', 'embedding_unavailable', 'invalid_source', 'document_revoked',
  ]).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  result: z.union([
    z.strictObject({
      datasetId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      totalCandidates: z.number().int().min(1).max(500),
    }),
    z.strictObject({
      source_id: z.uuid(), version_id: z.uuid(), chunk_ids: z.array(z.uuid()).min(1).max(32),
      created: z.boolean(), current: z.boolean(),
    }),
    z.strictObject({ deleted: z.literal(true) }),
  ]).nullable(),
});

export type DatasetJobRequest = z.infer<typeof datasetJobRequest>;
export type AsyncJobStatus = z.infer<typeof asyncJobStatus>;
