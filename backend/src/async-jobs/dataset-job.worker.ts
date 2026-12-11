import { setTimeout } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import { asyncJobStatus } from './async-jobs.contract';

const jobLease = z.strictObject({ id: z.string().uuid(), lease: z.string().uuid() }).nullable();
type WorkerRpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

export async function processOneDatasetJob(rpc: WorkerRpc) {
  const claim = await rpc('claim_async_job_v1', { p_kind: 'dataset_import' });
  if (claim.error) throw new Error('dataset_claim_failed');
  const lease = jobLease.parse(claim.data);
  if (!lease) return null;
  const processed = await rpc('process_dataset_job_v1', { p_id: lease.id, p_lease: lease.lease });
  if (processed.error) throw new Error('dataset_execution_unresolved');
  return asyncJobStatus.parse(processed.data);
}

export function datasetWorkerRpc(): WorkerRpc {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!legacyOperationsAvailable() || process.env.VECTORHIRE_ASYNC_DATASET_WORKER !== 'true' || !key || !url) {
    throw new Error('The dataset worker requires an explicitly enabled loopback fixture environment.');
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) },
  });

  return async (name, args) => client.rpc(name, args).abortSignal(AbortSignal.timeout(35_000));
}

export async function runDatasetWorker(rpc: WorkerRpc, signal: AbortSignal) {
  const logger = new Logger('WorkspaceDatasetWorker');
  while (!signal.aborted) {
    try {
      const status = await processOneDatasetJob(rpc);
      if (status) {
        logger.log({ event: 'dataset_job_transition', jobId: status.id, state: status.state, attempt: status.attempt });
        continue;
      }
    } catch {
      // A dropped response can follow a committed execution. The durable
      // transaction and lease decide recovery; this process does not replay it.
      logger.warn({ event: 'dataset_job_poll_unresolved' });
    }
    await setTimeout(1_000, undefined, { signal }).catch((error: unknown) => {
      if (!signal.aborted) throw error;
    });
  }
}
