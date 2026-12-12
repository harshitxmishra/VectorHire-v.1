import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hybridStagingAvailable, scopedOperationsAvailable } from './scoped-runtime';
import { legacyOperationsAvailable, legacyHttpOperationsAvailable } from './legacy-operations';

const staging = 'abcdefghijklmnopqrst';
beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('VECTORHIRE_HYBRID_STAGING', 'true');
  vi.stubEnv('VECTORHIRE_STAGING_PROJECT_REF', staging);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', `https://${staging}.supabase.co`);
  vi.stubEnv('SUPABASE_URL', `https://${staging}.supabase.co`);
  vi.stubEnv('FRONTEND_URL', 'http://127.0.0.1:3000');
  vi.stubEnv('VERCEL', ''); vi.stubEnv('CI', ''); vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('VECTORHIRE_LOCAL_LEGACY_HTTP', 'true');
});
afterEach(() => vi.unstubAllEnvs());

it('enables scoped hybrid operations without granting legacy access', () => {
  expect(hybridStagingAvailable()).toBe(true); expect(scopedOperationsAvailable()).toBe(true);
  expect(legacyOperationsAvailable()).toBe(false); expect(legacyHttpOperationsAvailable()).toBe(false);
});
it.each(['cnhubgisadpxjipeqpic', 'dhgdueglazyuoqlajwcn'])('denies existing project %s even when explicitly selected', (ref) => {
  vi.stubEnv('VECTORHIRE_STAGING_PROJECT_REF', ref); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', `https://${ref}.supabase.co`);
  vi.stubEnv('SUPABASE_URL', `https://${ref}.supabase.co`); expect(scopedOperationsAvailable()).toBe(false);
});
it.each([
  ['NODE_ENV', 'production'], ['VERCEL', '1'], ['CI', 'true'], ['VECTORHIRE_HYBRID_STAGING', 'false'],
  ['FRONTEND_URL', 'https://example.test'], ['SUPABASE_URL', 'https://other.supabase.co'],
  ['NEXT_PUBLIC_SUPABASE_URL', `https://${staging}.supabase.co/`],
])('fails closed for %s=%s', (key, value) => {
  vi.stubEnv(key, value); expect(scopedOperationsAvailable()).toBe(false);
});
