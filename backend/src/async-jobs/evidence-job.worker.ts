import { setTimeout } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { localPrivateClient } from '@/lib/supabase/local-private-client';
import { extractTextFromBase64 } from '@/lib/services/resume-service';
import { read_file_chunk } from '@/lib/services/repo-interrogator';
import { normalizeEvidenceSource } from '@/lib/evidence/source-normalization';
import { MINILM_MODEL, storageVector } from '../evidence-intelligence/evidence-intelligence.contract';
import { embedLocally } from '../evidence-intelligence/local-embedding';
import { StorageService } from '../storage/storage.service';

const leaseSchema = z.strictObject({ id: z.uuid(), lease: z.uuid() }).nullable();
const jobSchema = z.strictObject({
  id: z.uuid(), workspaceId: z.uuid(), actorId: z.uuid(), candidateId: z.number().int().positive(),
  attempt: z.number().int().min(1).max(3), input: z.record(z.string(), z.unknown()),
});
type WorkerRpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

function checked<T>(result: { data: unknown; error: unknown }, schema: z.ZodType<T>, code: string): T {
  if (result.error) throw new Error(code);
  const parsed = schema.safeParse(result.data);
  if (!parsed.success) throw new Error(code);
  return parsed.data;
}

function isUnavailable(error: unknown) {
  return error instanceof Error && ['source_unavailable', 'embedding_unavailable', 'temporary_database_error'].includes(error.message);
}

async function processEvidence(rpc: WorkerRpc, id: string, lease: string, heartbeat: () => Promise<boolean>) {
  const job = checked(await rpc('load_evidence_ingestion_v1', { p_id: id, p_lease: lease }), jobSchema.nullable(), 'evidence_load_failed');
  if (!job) return;
  const sourceValue = job.input.source;
  if (!sourceValue || typeof sourceValue !== 'object' || Array.isArray(sourceValue)) throw new Error('invalid_source');
  const source = sourceValue as Record<string, unknown>;

  let content: string;
  let sourceRef: string;
  let revision: string;
  let observedAt: string;
  if (source.sourceType === 'resume') {
    const documentId = z.uuid().parse(source.documentId).toLowerCase();
    const { client } = localPrivateClient();
    const storageKey = `${job.workspaceId}/candidates/${job.candidateId}/${documentId}`;
    const { data, error } = await client.storage.from('documents').download(storageKey);
    if (error || !data || data.size < 5 || data.size > 5 * 1024 * 1024) throw new Error('source_unavailable');
    const buffer = Buffer.from(await data.arrayBuffer());
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('invalid_source');
    try { content = await extractTextFromBase64(buffer.toString('base64'), 'application/pdf'); }
    catch { throw new Error('invalid_source'); }
    revision = `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
    sourceRef = `document:${documentId}`;
    observedAt = new Date().toISOString();
  } else if (source.sourceType === 'source_code') {
    const owner = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/).parse(source.owner);
    const repository = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/).parse(source.repository);
    const commitSha = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i).parse(source.commitSha);
    const path = z.string().min(1).max(150).parse(source.path);
    const firstLine = z.number().int().min(1).parse(source.firstLine ?? 1);
    let collected: Awaited<ReturnType<typeof read_file_chunk>>;
    try { collected = await read_file_chunk(owner, repository, path, firstLine, firstLine + 39, commitSha); }
    catch { throw new Error('source_unavailable'); }
    content = collected.content;
    sourceRef = `https://github.com/${owner}/${repository}/blob/${commitSha}/${path}`;
    revision = commitSha.toLowerCase();
    observedAt = new Date().toISOString();
  } else throw new Error('invalid_source');

  if (!(await heartbeat())) return;
  let normalized;
  try {
    normalized = normalizeEvidenceSource(source.sourceType === 'resume'
      ? { sourceType: 'resume', sourceKey: sourceRef, sourceRevision: revision, observedAt, content }
      : { sourceType: 'source_code', owner: source.owner, repository: source.repository,
        commitSha: source.commitSha, path: source.path, firstLine: source.firstLine ?? 1,
        visibility: 'public', collectionStatus: 'complete', observedAt, content });
  } catch { throw new Error('invalid_source'); }

  const digestToBody = new Map<string, string>();
  for (const chunk of normalized.chunks) digestToBody.set(createHash('sha256').update(chunk.body).digest('hex'), chunk.body);
  const digestList = [...digestToBody.keys()];
  if (!digestList.length) throw new Error('invalid_source');
  const missing = checked(await rpc('missing_evidence_job_embeddings_v1', {
    p_id: id, p_lease: lease, p_digests: digestList,
  }), z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(32)
    .refine((values) => values.every((value) => digestToBody.has(value))), 'embedding_cache_read_failed');
  const vectors = new Map<string, number[]>();
  if (missing.length) {
    try {
      const values = await embedLocally(missing.map((digest) => digestToBody.get(digest)!));
      missing.forEach((digest, index) => vectors.set(digest, values[index]));
    } catch { throw new Error('embedding_unavailable'); }
  }
  if (!(await heartbeat())) return;
  const result = await rpc('complete_evidence_ingestion_v1', {
    p_id: id, p_lease: lease, p_source_ref: sourceRef, p_revision: normalized.sourceRevision,
    p_observed_at: normalized.observedAt, p_fresh_until: normalized.freshUntil, p_model: MINILM_MODEL,
    p_chunks: normalized.chunks.map((chunk) => {
      const digest = createHash('sha256').update(chunk.body).digest('hex');
      const vector = vectors.get(digest);
      return { body: chunk.body, chunk_index: chunk.chunkIndex, locator: chunk.locator,
        ...(vector ? { embedding: storageVector(vector, MINILM_MODEL) } : {}) };
    }),
  });
  if (result.error) {
    // PostgreSQL performs an all-or-nothing evidence/version/job transition.
    // A failed transaction is safe to retry under the same idempotent job.
    const code = typeof result.error === 'object' && result.error !== null && 'code' in result.error
      ? (result.error as { code: unknown }).code : null;
    if (code === '42501') return; // Revoked actor or expired/cancelled lease; the DB owns recovery.
    if (code === 'P0002') throw new Error('document_revoked');
    throw new Error('temporary_database_error');
  }
}

export async function processOneEvidenceJob(rpc: WorkerRpc) {
  const claim = checked(await rpc('claim_async_job_v1', { p_kind: 'evidence_ingestion' }), leaseSchema, 'evidence_claim_failed');
  if (!claim) return null;
  let leaseValid = true;
  let heartbeatBusy = false;
  const heartbeat = async () => {
    if (!leaseValid) return false;
    try {
      const response = await rpc('heartbeat_evidence_ingestion_v1', { p_id: claim.id, p_lease: claim.lease });
      if (response.error || response.data !== true) leaseValid = false;
    } catch { leaseValid = false; }
    return leaseValid;
  };
  const timer = setInterval(() => {
    if (heartbeatBusy || !leaseValid) return;
    heartbeatBusy = true;
    void heartbeat().finally(() => { heartbeatBusy = false; });
  }, 30_000);
  timer.unref?.();
  try {
    await processEvidence(rpc, claim.id, claim.lease, heartbeat);
  } catch (error) {
    const failure = error instanceof z.ZodError ? 'invalid_source'
      : error instanceof Error ? error.message : 'temporary_database_error';
    if (!['source_unavailable', 'embedding_unavailable', 'invalid_source', 'document_revoked'].includes(failure)) {
      // Lost leases and dropped responses are resolved by the database lease/recovery protocol.
      if (failure === 'evidence_load_failed' || failure === 'embedding_cache_read_failed' || failure === 'temporary_database_error') {
        await rpc('fail_evidence_ingestion_v1', { p_id: claim.id, p_lease: claim.lease, p_failure: 'temporary_database_error', p_retryable: true });
        return claim.id;
      }
      if (leaseValid) await rpc('fail_evidence_ingestion_v1', {
        p_id: claim.id, p_lease: claim.lease, p_failure: 'temporary_database_error', p_retryable: true,
      });
      return claim.id;
    }
    if (leaseValid) await rpc('fail_evidence_ingestion_v1', { p_id: claim.id, p_lease: claim.lease,
      p_failure: failure, p_retryable: isUnavailable(error) });
  } finally {
    clearInterval(timer);
  }
  return claim.id;
}

export async function processOneDocumentCleanup(rpc: WorkerRpc, storage: StorageService) {
  const claim = checked(await rpc('claim_async_job_v1', { p_kind: 'document_cleanup' }), leaseSchema, 'cleanup_claim_failed');
  if (!claim) return null;
  try {
    const task = checked(await rpc('load_document_cleanup_v1', { p_id: claim.id, p_lease: claim.lease }),
      z.strictObject({ id: z.uuid(), documentId: z.uuid(), storageKey: z.string().min(1).max(300) }).nullable(), 'cleanup_load_failed');
    if (!task) return claim.id;
    await storage.deletePrivateSupabaseDocument(task.storageKey);
    const completed = await rpc('complete_document_cleanup_v1', { p_id: claim.id, p_lease: claim.lease });
    if (completed.error) throw new Error('cleanup_completion_unconfirmed');
  } catch {
    await rpc('fail_document_cleanup_v1', { p_id: claim.id, p_lease: claim.lease, p_retryable: true });
  }
  return claim.id;
}

export function evidenceWorkerRpc(): WorkerRpc {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!scopedOperationsAvailable() || process.env.VECTORHIRE_ASYNC_EVIDENCE_WORKER !== 'true' || !key || !url) {
    throw new Error('The evidence worker requires an explicitly enabled loopback fixture environment.');
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) } });
  return async (name, args) => client.rpc(name, args).abortSignal(AbortSignal.timeout(35_000));
}

export async function runEvidenceWorkers(rpc: WorkerRpc, storage: StorageService, signal: AbortSignal) {
  const logger = new Logger('WorkspaceEvidenceWorker');
  let recoveredAt = 0;
  while (!signal.aborted) {
    try {
      if (Date.now() - recoveredAt >= 60_000) {
        const recovery = await rpc('recover_abandoned_document_uploads_v1', { p_limit: 20 });
        checked(recovery, z.number().int().min(0).max(20), 'upload_recovery_unconfirmed');
        recoveredAt = Date.now();
      }
      const evidenceId = await processOneEvidenceJob(rpc);
      const cleanupId = await processOneDocumentCleanup(rpc, storage);
      if (evidenceId || cleanupId) continue;
    } catch {
      logger.warn({ event: 'evidence_job_poll_unresolved' });
    }
    await setTimeout(1_000, undefined, { signal }).catch((error: unknown) => { if (!signal.aborted) throw error; });
  }
}
