import { datasetWorkerRpc, runDatasetWorker } from './dataset-job.worker';
import { evidenceWorkerRpc, runEvidenceWorkers } from './evidence-job.worker';
import { StorageService } from '../storage/storage.service';

const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

async function main() {
  const tasks: Promise<void>[] = [];
  if (process.env.VECTORHIRE_ASYNC_DATASET_WORKER === 'true') tasks.push(runDatasetWorker(datasetWorkerRpc(), controller.signal));
  if (process.env.VECTORHIRE_ASYNC_EVIDENCE_WORKER === 'true') {
    tasks.push(runEvidenceWorkers(evidenceWorkerRpc(), new StorageService(), controller.signal));
  }
  if (!tasks.length) throw new Error('No isolated fixture worker is enabled.');
  await Promise.all(tasks);
}

main().catch(() => {
  process.stderr.write('Workspace dataset worker stopped or was not configured for isolated fixtures.\n');
  process.exitCode = 1;
});
