import { datasetWorkerRpc, runDatasetWorker } from './dataset-job.worker';

const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

async function main() {
  const rpc = datasetWorkerRpc();
  await runDatasetWorker(rpc, controller.signal);
}

main().catch(() => {
  process.stderr.write('Workspace dataset worker stopped or was not configured for isolated fixtures.\n');
  process.exitCode = 1;
});
