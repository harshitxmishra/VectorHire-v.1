import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { dispatchEffect } from '../src/async-jobs/dispatch-effect';
import { datasetWorkerRpc, processOneDatasetJob } from '../src/async-jobs/dataset-job.worker';

afterEach(() => vi.unstubAllEnvs());

it('does not start the dataset worker in production or retry a lost execution acknowledgement', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('VECTORHIRE_ASYNC_DATASET_WORKER', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'synthetic');
  expect(() => datasetWorkerRpc()).toThrow('explicitly enabled loopback');
  const lease = { id: randomUUID(), lease: randomUUID() };
  const rpc = vi.fn().mockResolvedValueOnce({ data: lease, error: null })
    .mockResolvedValueOnce({ data: null, error: new Error('simulated dropped response') });
  await expect(processOneDatasetJob(rpc)).rejects.toThrow('dataset_execution_unresolved');
  expect(rpc.mock.calls).toEqual([
    ['claim_async_job_v1', { p_kind: 'dataset_import' }],
    ['process_dataset_job_v1', { p_id: lease.id, p_lease: lease.lease }],
  ]);
});

const lease = { id: randomUUID(), lease: randomUUID() };
const intent = { id: lease.id, workspaceId: randomUUID(), candidateId: 1, kind: 'assessment', providerKey: lease.id, input: {} };

it('separates provider acceptance from delivery and cannot send when durable dispatch is denied', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: intent, error: null })
    .mockResolvedValueOnce({ data: { state: 'provider_accepted' }, error: null })
    .mockResolvedValueOnce({ data: null, error: { code: '42501' } });
  const fakeProvider = vi.fn().mockResolvedValue({ outcome: 'accepted', reference: 'fixture-ack' });
  const signal = new AbortController().signal;
  await expect(dispatchEffect(rpc, lease, fakeProvider, signal)).resolves.toBe('provider_accepted');
  expect(fakeProvider.mock.calls[0][0].providerKey).toBe(lease.id);
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_outcome: 'accepted', p_reference: 'fixture-ack' });
  await expect(dispatchEffect(rpc, lease, fakeProvider, signal)).rejects.toThrow('not authorized');
  expect(fakeProvider).toHaveBeenCalledTimes(1);
});

it('routes an ambiguous provider timeout to reconciliation without replay', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: intent, error: null })
    .mockResolvedValueOnce({ data: { state: 'needs_reconciliation' }, error: null });
  const stop = new AbortController();
  const fakeProvider = vi.fn(() => {
    stop.abort();
    return new Promise<never>(() => {});
  });
  await expect(dispatchEffect(rpc, lease, fakeProvider, stop.signal)).resolves.toBe('needs_reconciliation');
  expect(fakeProvider).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[1][1]).toMatchObject({ p_outcome: 'unknown', p_reference: null });
});
