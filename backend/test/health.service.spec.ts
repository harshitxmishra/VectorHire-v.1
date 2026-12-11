import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HealthService } from '../src/health/health.service';
import { supabase } from '@/lib/supabase/client';

vi.mock('@/lib/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));

describe('Database readiness', () => {
  beforeEach(() => vi.resetAllMocks());

  it('uses the data-free readiness RPC', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: true, error: null } as never);
    expect(await new HealthService().isDatabaseHealthy()).toMatchObject({ status: 'healthy', latencyMs: expect.any(Number) });
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('workspace_data_ready');
  });

  it('degrades for an unexpected or unavailable probe', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    expect((await new HealthService().isDatabaseHealthy()).status).toBe('unavailable');
    vi.mocked(supabase.rpc).mockRejectedValue(new Error('Connection timeout to Supabase'));
    expect((await new HealthService().isDatabaseHealthy()).status).toBe('unavailable');
  });
});
