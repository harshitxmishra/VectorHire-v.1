import { supabase } from '@/lib/supabase/client';
import { Candidate, PipelineStage } from '@/lib/types';
import { projectCandidateIntelligence } from '@/lib/services/candidate-intelligence';
import {
  CandidateRepository,
  CandidateFilters,
  CandidateSortField,
  PaginatedCandidates,
  CreateCandidateData,
  UpdateCandidateData,
} from './candidate-repository';

export const CANDIDATE_DIRECTORY_COLUMNS =
  'id, full_name, email, college, branch, status, ai_score, ai_evaluation, ai_evaluated_at, github_last_analyzed, test_code, test_la, resume_url, github, created_at';

const ALLOWED_SORTS: Record<CandidateSortField, string> = {
  ai_score: 'id',
  created_at: 'created_at',
  full_name: 'full_name',
  test_code: 'test_code',
  id: 'id',
};

export class SupabaseCandidateRepository implements CandidateRepository {
  async findAll(filters?: CandidateFilters): Promise<Candidate[]> {
    if (filters?.minScore !== undefined || filters?.maxScore !== undefined || filters?.sortBy === 'ai_score') {
      const result = await this.findPaginated(filters);
      return result.candidates;
    }

    let query = supabase
      .from('candidates')
      .select('*')
      .order('created_at', { ascending: false }).order('id', { ascending: true });

    if (filters?.status) {
      query = query.eq('status', filters.status);
    }
    if (filters?.college) {
      query = query.eq('college', filters.college);
    }
    if (filters?.search) {
      query = query.or(
        `full_name.ilike.%${filters.search}%,email.ilike.%${filters.search}%,college.ilike.%${filters.search}%,branch.ilike.%${filters.search}%`
      );
    }
    if (filters?.limit) {
      query = query.limit(filters.limit);
    }
    if (filters?.offset) {
      query = query.range(filters.offset, filters.offset + (filters.limit ?? 10) - 1);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Database error fetching candidates: ${error.message}`);
    }
    return (data ?? []).map(projectCandidateIntelligence);
  }

  async findPaginated(filters?: CandidateFilters): Promise<PaginatedCandidates> {
    const page = filters?.page && filters.page > 0 ? filters.page : 1;
    const limit = filters?.limit && filters.limit > 0 ? Math.min(filters.limit, 100) : 20;
    const offset = filters?.offset !== undefined ? filters.offset : (page - 1) * limit;

    let query = supabase
      .from('candidates')
      .select(CANDIDATE_DIRECTORY_COLUMNS, { count: 'exact' });

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.college && filters.college !== 'all') {
      query = query.eq('college', filters.college);
    }
    if (filters?.search && filters.search.trim()) {
      const s = filters.search.trim();
      query = query.or(
        `full_name.ilike.%${s}%,email.ilike.%${s}%,college.ilike.%${s}%,branch.ilike.%${s}%`
      );
    }

    // Sort configuration with allowlist
    const sortField =
      filters?.sortBy && ALLOWED_SORTS[filters.sortBy]
        ? ALLOWED_SORTS[filters.sortBy]
        : 'created_at';
    const isAsc = filters?.sortOrder === 'asc';

    query = query.order(sortField, { ascending: isAsc });

    // Deterministic secondary sort
    if (sortField !== 'id') {
      query = query.order('id', { ascending: true });
    }

    if (filters?.sortBy === 'ai_score' || filters?.minScore !== undefined || filters?.maxScore !== undefined) {
      // Validate before ranking or filtering. Refuse to return a misleading top page if the API clips the scan.
      const { data, count, error } = await query.returns<Candidate[]>();
      if (error || count == null || count !== data?.length) {
        throw new Error('Validated score filtering is unavailable for this candidate set. Narrow the search first.');
      }
      const candidates = data.map(projectCandidateIntelligence).filter(({ ai_score }) => {
        if (filters.minScore === undefined && filters.maxScore === undefined) return true;
        return ai_score !== null && (filters.minScore === undefined || ai_score >= filters.minScore)
          && (filters.maxScore === undefined || ai_score <= filters.maxScore);
      });
      if (filters.sortBy === 'ai_score') {
        candidates.sort((a, b) => {
          if (a.ai_score === null && b.ai_score === null) return a.id - b.id;
          if (a.ai_score === null) return 1;
          if (b.ai_score === null) return -1;
          const scoreOrder = isAsc ? a.ai_score - b.ai_score : b.ai_score - a.ai_score;
          return scoreOrder || a.id - b.id;
        });
      }
      return {
        candidates: candidates.slice(offset, offset + limit),
        total: candidates.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(candidates.length / limit)),
      };
    }

    query = query.range(offset, offset + limit - 1);

    const { data, count, error } = await query.returns<Candidate[]>();
    if (error) {
      throw new Error(`Database error fetching paginated candidates: ${error.message}`);
    }

    const total = count ?? data?.length ?? 0;
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      candidates: (data ?? []).map(projectCandidateIntelligence),
      total,
      page,
      limit,
      totalPages,
    };
  }

  async findById(id: number): Promise<Candidate | null> {
    const { data, error } = await supabase
      .from('candidates')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw new Error(`Database error fetching candidate ${id}: ${error.message}`);
    }
    return data ? projectCandidateIntelligence(data) : null;
  }

  async findByIds(ids: number[]): Promise<Candidate[]> {
    if (ids.length === 0) return [];

    const { data, error } = await supabase
      .from('candidates')
      .select('*')
      .in('id', ids);

    if (error) {
      throw new Error(`Database error fetching candidates: ${error.message}`);
    }
    return (data ?? []).map(projectCandidateIntelligence);
  }

  async create(candidate: CreateCandidateData): Promise<Candidate> {
    const { data, error } = await supabase
      .from('candidates')
      .insert(candidate)
      .select()
      .single();

    if (error) {
      throw new Error(`Database error creating candidate: ${error.message}`);
    }
    return projectCandidateIntelligence(data);
  }

  async createMany(candidates: CreateCandidateData[]): Promise<Candidate[]> {
    if (candidates.length === 0) return [];

    const { data, error } = await supabase
      .from('candidates')
      .insert(candidates)
      .select();

    if (error) {
      throw new Error(`Database error bulk-inserting candidates: ${error.message}`);
    }
    return (data ?? []).map(projectCandidateIntelligence);
  }

  async updateStatus(id: number, status: PipelineStage | string): Promise<Candidate> {
    const { data, error } = await supabase
      .from('candidates')
      .update({ status })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw new Error(`Database error updating candidate ${id} status: ${error.message}`);
    }
    return projectCandidateIntelligence(data);
  }

  async updateStatusMany(ids: number[], status: PipelineStage | string): Promise<Candidate[]> {
    if (ids.length === 0) return [];

    const { data, error } = await supabase
      .from('candidates')
      .update({ status })
      .in('id', ids)
      .select();

    if (error) {
      throw new Error(`Database error bulk-updating candidate statuses: ${error.message}`);
    }
    return (data ?? []).map(projectCandidateIntelligence);
  }

  async update(id: number, patch: UpdateCandidateData): Promise<Candidate> {
    const { data, error } = await supabase
      .from('candidates')
      .update(patch)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw new Error(`Database error updating candidate ${id}: ${error.message}`);
    }
    return projectCandidateIntelligence(data);
  }

  async updateByEmail(email: string, patch: UpdateCandidateData): Promise<number[]> {
    const { data, error } = await supabase
      .from('candidates')
      .update(patch)
      .ilike('email', email)
      .select('id');

    if (error) {
      throw new Error(`Database error updating candidate by email: ${error.message}`);
    }
    return (data ?? []).map((row) => row.id);
  }

  async delete(id: number): Promise<void> {
    const { error } = await supabase
      .from('candidates')
      .delete()
      .eq('id', id);

    if (error) {
      throw new Error(`Database error deleting candidate ${id}: ${error.message}`);
    }
  }

  async deleteAll(): Promise<void> {
    const { error } = await supabase
      .from('candidates')
      .delete()
      .not('id', 'is', null);

    if (error) {
      throw new Error(`Database error clearing candidate table: ${error.message}`);
    }
  }
}
