import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HealthService } from '../src/health/health.service';
import { supabase } from '@/lib/supabase/client';

// Mock supabase client
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(),
  },
}));

describe('HealthService (Phase 5.3)', () => {
  let service: HealthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new HealthService();
  });

  it('should report database healthy when probe query succeeds', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: true, error: null } as any);

    const result = await service.isDatabaseHealthy();

    expect(result.status).toBe('healthy');
    expect(result.latencyMs).toBeDefined();
    expect(typeof result.latencyMs).toBe('number');
    expect(result.error).toBeUndefined();
    expect(supabase.rpc).toHaveBeenCalledWith('vectorhire_database_health', {});
  });

  it('should report database unavailable when probe returns database error', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null, error: { message: 'Database not ready' },
    } as any);

    const result = await service.isDatabaseHealthy();

    expect(result.status).toBe('unavailable');
    expect(result.error).toContain('Database not ready');
    expect(result.latencyMs).toBeDefined();
  });

  it('should report database unavailable when query rejects or network fails', async () => {
    vi.mocked(supabase.rpc).mockRejectedValue(new Error('Connection timeout to Supabase'));

    const result = await service.isDatabaseHealthy();

    expect(result.status).toBe('unavailable');
    expect(result.error).toContain('Connection timeout to Supabase');
  });
});
