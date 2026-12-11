import { afterEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => sdk);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.clearAllMocks();
});

describe('Legacy Supabase runtime credentials', () => {
  it.each([
    ['production', 'http://127.0.0.1:54321', 'publishable-fixture'],
    ['development', 'https://synthetic.example.test', 'publishable-fixture'],
    ['development', 'http://127.0.0.1:54321', 'service-fixture'],
  ] as const)('selects the expected key in %s against %s', async (environment, url, expected) => {
    vi.stubEnv('NODE_ENV', environment);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
    vi.stubEnv('SUPABASE_URL', url);
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'publishable-fixture');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-fixture');
    await import('@/lib/supabase/client');
    expect(sdk.createClient).toHaveBeenCalledWith(url, expected, expect.anything());
  });
});
