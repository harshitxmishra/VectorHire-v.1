import { randomUUID, createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const embed = vi.fn();
const readRepository = vi.fn();
const normalize = vi.fn();
vi.mock('../src/evidence-intelligence/local-embedding', () => ({ embedLocally: (...args: unknown[]) => embed(...args) }));
vi.mock('@/lib/services/repo-interrogator', () => ({ read_file_chunk: (...args: unknown[]) => readRepository(...args) }));
vi.mock('@/lib/evidence/source-normalization', () => ({ normalizeEvidenceSource: (...args: unknown[]) => normalize(...args) }));

import { processOneEvidenceJob, processOneDocumentCleanup } from '../src/async-jobs/evidence-job.worker';

const id = randomUUID();
const lease = randomUUID();
const workspaceId = randomUUID();
const actorId = randomUUID();
const chunkBody = 'Synthetic repository evidence';
const normalized = {
  sourceType: 'source_code', sourceKey: 'org/repo/src/app.ts', sourceRevision: 'a'.repeat(40),
  sourceUrl: 'https://github.com/org/repo/blob/aaaa/src/app.ts', observedAt: '2026-01-01T00:00:00.000Z',
  freshUntil: '2026-04-01T00:00:00.000Z',
  chunks: [{ body: chunkBody, chunkIndex: 0, locator: 'src/app.ts:L1-L1' }],
};

beforeEach(() => {
  embed.mockReset(); readRepository.mockReset(); normalize.mockReset();
  readRepository.mockResolvedValue({ content: chunkBody }); normalize.mockReturnValue(normalized);
  embed.mockResolvedValue([Array.from({ length: 384 }, () => 0.25)]);
});
afterEach(() => vi.unstubAllEnvs());

function makeRpc(cached: string[] = []) {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'claim_async_job_v1') return { data: { id, lease }, error: null };
    if (name === 'load_evidence_ingestion_v1') return { data: { id, workspaceId, actorId, candidateId: 7, attempt: 1,
      input: { jobId: null, source: { sourceType: 'source_code', owner: 'org', repository: 'repo',
        commitSha: 'a'.repeat(40), path: 'src/app.ts', firstLine: 1 } } }, error: null };
    if (name === 'heartbeat_evidence_ingestion_v1') return { data: true, error: null };
    if (name === 'missing_evidence_job_embeddings_v1') return { data: cached, error: null };
    if (name === 'complete_evidence_ingestion_v1') return { data: { created: true }, error: null };
    return { data: null, error: null };
  });
  return rpc;
}

it('reuses all cached chunk embeddings without invoking the provider', async () => {
  const rpc = makeRpc([]);
  await expect(processOneEvidenceJob(rpc)).resolves.toBe(id);
  expect(embed).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith('complete_evidence_ingestion_v1', expect.objectContaining({
    p_chunks: [expect.objectContaining({ body: chunkBody })],
  }));
});

it('calls MiniLM exactly once for a missing embedding', async () => {
  const digest = createHash('sha256').update(chunkBody).digest('hex');
  const rpc = makeRpc([digest]);
  await processOneEvidenceJob(rpc);
  expect(rpc).toHaveBeenCalledWith('missing_evidence_job_embeddings_v1', expect.objectContaining({ p_digests: [digest] }));
  expect(embed).toHaveBeenCalledTimes(1);
  expect(embed).toHaveBeenCalledWith([chunkBody]);
});

it('stops processing after a rejected heartbeat without committing or embedding', async () => {
  const base = makeRpc([createHash('sha256').update(chunkBody).digest('hex')]);
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'heartbeat_evidence_ingestion_v1') throw new Error('connection lost');
    return base(name);
  });
  await processOneEvidenceJob(rpc);
  expect(embed).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalledWith('complete_evidence_ingestion_v1', expect.anything());
});

it('terminates invalid persisted source input instead of repeatedly leasing it', async () => {
  const base = makeRpc();
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    const result = await base(name);
    if (name === 'load_evidence_ingestion_v1') (result.data as any).input.source.commitSha = 'invalid';
    return result;
  });
  await processOneEvidenceJob(rpc);
  expect(rpc).toHaveBeenCalledWith('fail_evidence_ingestion_v1', {
    p_id: id, p_lease: lease, p_failure: 'invalid_source', p_retryable: false,
  });
});

it('records cleanup completion failure for durable recovery after storage deletion', async () => {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'claim_async_job_v1') return { data: { id, lease }, error: null };
    if (name === 'load_document_cleanup_v1') return { data: { id, documentId: randomUUID(), storageKey: workspaceId + '/candidates/7/' + randomUUID() }, error: null };
    if (name === 'complete_document_cleanup_v1') return { data: null, error: { code: '08006' } };
    return { data: null, error: null };
  });
  const remove = vi.fn().mockResolvedValue(undefined);
  await processOneDocumentCleanup(rpc, { deletePrivateSupabaseDocument: remove } as never);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith('fail_document_cleanup_v1', { p_id: id, p_lease: lease, p_retryable: true });
});

it('records source failures for bounded retry without embedding or completing', async () => {
  readRepository.mockRejectedValue(new Error('provider unavailable'));
  const rpc = makeRpc([]);
  await expect(processOneEvidenceJob(rpc)).resolves.toBe(id);
  expect(embed).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith('fail_evidence_ingestion_v1', {
    p_id: id, p_lease: lease, p_failure: 'source_unavailable', p_retryable: true,
  });
  expect(rpc).not.toHaveBeenCalledWith('complete_evidence_ingestion_v1', expect.anything());
});
