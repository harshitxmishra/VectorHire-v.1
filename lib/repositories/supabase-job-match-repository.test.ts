import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase/client';
import { SupabaseJobMatchRepository } from './supabase-job-match-repository';

vi.mock('@/lib/supabase/client', () => ({ supabase: { from: vi.fn() } }));

describe('Historical JD match repository', () => {
  const repository = new SupabaseJobMatchRepository();
  beforeEach(() => vi.clearAllMocks());

  it('excludes unversioned rows from single-job and cross-job rankings', async () => {
    expect(await repository.findByJobDescriptionId(2)).toEqual([]);
    expect(await repository.findBestScoresPerCandidate()).toEqual({});
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('makes paginated match history and metrics unavailable even when candidates exist', async () => {
    vi.mocked(supabase.from).mockReturnValue({ select: vi.fn().mockResolvedValue({ count: 4 }) } as never);
    expect(await repository.findPaginatedByJobId(2, { minScore: 80 })).toMatchObject({
      matches: [], candidateCount: 4, availability: 'historical_unverified',
      metrics: { totalMatches: 0, highMatchCount: 0, averageMatchScore: null },
    });
    expect(supabase.from).toHaveBeenCalledExactlyOnceWith('candidates');
  });

  it('fails when the candidate count is unavailable', async () => {
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockResolvedValue({ error: { message: 'offline' } }),
    } as never);
    await expect(repository.findPaginatedByJobId(2)).rejects.toThrow('Candidate count unavailable.');
  });

  it('cannot overwrite an archived row with a preview', async () => {
    await expect(repository.upsert({ candidate_id: 1, job_description_id: 2 } as never))
      .rejects.toThrow('versioned storage');
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
