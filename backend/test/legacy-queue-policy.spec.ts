import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRedisClient } from '../src/queue/redis.config';
import { legacyQueuesAvailable } from '../src/queue/legacy-queue-policy';
import { QueueService } from '../src/queue/queue.service';
import { DemonstratorWorker } from '../src/queue/demonstrator/demonstrator.worker';
import { AiEvaluationWorker } from '../src/queue/ai/ai-evaluation.worker';
import { DatasetWorker } from '../src/queue/dataset/dataset.worker';
import { EmailWorker } from '../src/queue/email/email.worker';
import { GithubWorker } from '../src/queue/github/github.worker';
import { ResumeWorker } from '../src/queue/resume/resume.worker';

vi.mock('../src/queue/redis.config', () => ({ createRedisClient: vi.fn() }));

function fixtureEnvironment() {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_QUEUES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379/2');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('Legacy queue fixture boundary', () => {
  it('requires an opted-in local database and Redis address with no alternate connection options', () => {
    fixtureEnvironment();
    expect(legacyQueuesAvailable()).toBe(true);

    for (const address of ['redis://cache.example.test:6379', 'https://127.0.0.1',
      'redis://127.0.0.1?host=cache.example.test', 'redis://127.0.0.1/arbitrary']) {
      vi.stubEnv('REDIS_URL', address);
      expect(legacyQueuesAvailable()).toBe(false);
    }

    vi.stubEnv('REDIS_URL', undefined);
    vi.stubEnv('REDIS_HOST', '::1');
    expect(legacyQueuesAvailable()).toBe(true);
    vi.stubEnv('SUPABASE_URL', 'https://database.example.test');
    expect(legacyQueuesAvailable()).toBe(false);
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_QUEUES', 'false');
    expect(legacyQueuesAvailable()).toBe(false);
  });

  it('starts no legacy Redis connection in production even with both fixture flags set', async () => {
    fixtureEnvironment();
    vi.stubEnv('NODE_ENV', 'production');
    const queue = new QueueService();
    const workers = [
      new DemonstratorWorker(), new AiEvaluationWorker({} as never), new DatasetWorker({} as never),
      new EmailWorker({} as never), new GithubWorker({} as never), new ResumeWorker({} as never),
    ];
    for (const lifecycle of [queue, ...workers]) lifecycle.onModuleInit();
    expect(createRedisClient).not.toHaveBeenCalled();
    expect(workers.every((worker) => worker.getWorkerInstance() === undefined)).toBe(true);
    await expect(queue.isRedisHealthy()).resolves.toEqual({ status: 'disabled' });
    expect(queue.getDemonstratorQueueInstance()).toBeUndefined();
  });
});
