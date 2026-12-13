import { JobMatchResult } from '@/lib/types';
import {
  JobMatchRepository,
  JobMatchFilters,
  PaginatedJobMatches,
} from '@/lib/repositories/job-match-repository';
import { SupabaseJobMatchRepository } from '@/lib/repositories/supabase-job-match-repository';

const defaultJobMatchRepository = new SupabaseJobMatchRepository();

export async function getJobMatchesForJD(
  jobDescriptionId: number,
  repo: JobMatchRepository = defaultJobMatchRepository
): Promise<JobMatchResult[]> {
  return repo.findByJobDescriptionId(jobDescriptionId);
}

export async function getJobMatchesPaginated(
  jobDescriptionId: number,
  filters?: JobMatchFilters,
  repo: JobMatchRepository = defaultJobMatchRepository
): Promise<PaginatedJobMatches> {
  return repo.findPaginatedByJobId(jobDescriptionId, filters);
}

export async function getBestMatchPerCandidate(
  repo: JobMatchRepository = defaultJobMatchRepository
): Promise<Record<number, number>> {
  return repo.findBestScoresPerCandidate();
}
