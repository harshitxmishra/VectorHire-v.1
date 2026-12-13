import { supabase } from '@/lib/supabase/client';
import { getVerifiedWorkspaceId } from '@/lib/workspaces/request-context';
import type { JobMatchResult } from '@/lib/types';
import type {
  JobMatchRepository,
  JobMatchFilters,
  UpsertJobMatchData,
  PaginatedJobMatches,
} from './job-match-repository';

export class SupabaseJobMatchRepository implements JobMatchRepository {
  async findByJobDescriptionId(_jobDescriptionId: number): Promise<JobMatchResult[]> {
    return [];
  }

  async findBestScoresPerCandidate(): Promise<Record<number, number>> {
    return {};
  }

  async findPaginatedByJobId(
    _jobDescriptionId: number,
    filters?: JobMatchFilters
  ): Promise<PaginatedJobMatches> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('candidates')
      .select('id', { count: 'exact', head: true });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { count, error } = await query;

    if (error) throw new Error('Candidate count unavailable.');

    return {
      matches: [],
      total: 0,
      page: Math.max(1, filters?.page ?? 1),
      limit: Math.max(1, Math.min(100, filters?.limit ?? 25)),
      totalPages: 1,
      metrics: { totalMatches: 0, highMatchCount: 0, averageMatchScore: null },
      candidateCount: count ?? 0,
      totalMatchesForJob: 0,
      availability: 'historical_unverified',
    };
  }

  async upsert(_input: UpsertJobMatchData): Promise<JobMatchResult> {
    throw new Error('Durable JD matching requires versioned storage that preserves historical results.');
  }
}
