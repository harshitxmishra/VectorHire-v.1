import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

export const LEGACY_FIXTURE_QUEUE_PREFIX = 'vectorhire-local-fixtures';

export function legacyQueuesAvailable(): boolean {
  if (!legacyOperationsAvailable() || process.env.VECTORHIRE_LOCAL_LEGACY_QUEUES !== 'true') return false;

  const address = process.env.REDIS_URL;
  if (!address) return ['127.0.0.1', '::1'].includes(process.env.REDIS_HOST || '127.0.0.1');

  try {
    const redis = new URL(address);
    return ['redis:', 'rediss:'].includes(redis.protocol)
      && ['127.0.0.1', '[::1]'].includes(redis.hostname)
      && /^\/?\d*$/.test(redis.pathname)
      && !redis.search && !redis.hash;
  } catch {
    return false;
  }
}
