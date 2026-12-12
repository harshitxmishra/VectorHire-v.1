import { completedEvaluation } from '../../backend/test/fixtures/evaluation';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  SupabaseCandidateRepository,
  CANDIDATE_DIRECTORY_COLUMNS,
} from './supabase-candidate-repository';
import { supabase } from '@/lib/supabase/client';

vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('SupabaseCandidateRepository', () => {
  let repository: SupabaseCandidateRepository;

  const mockCandidate = {
    id: 1,
    full_name: 'John Doe',
    email: 'john@example.com',
    college: 'MIT',
    cgpa: 9.2,
    status: 'Screening',
    ai_score: 88,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    repository = new SupabaseCandidateRepository();
  });

  it('should find all candidates without ranking by the stored score', async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      then: (resolve: (result: unknown) => void) => resolve({ data: [mockCandidate], error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.findAll();
    expect(result).toMatchObject([{ id: mockCandidate.id, ai_score: null, intelligence_status: 'historical_unverified' }]);
    expect(supabase.from).toHaveBeenCalledWith('candidates');
    expect(mockQuery.select).toHaveBeenCalledWith('*');
    expect(mockQuery.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });

  function scoreQuery(count: number) {
    const rows = [
      { ...mockCandidate, ai_score: 100, ai_evaluation: { score: 100 } },
      { ...mockCandidate, id: 2, ai_score: 5, ai_evaluation: completedEvaluation() },
      { ...mockCandidate, id: 3, ai_score: 95, ai_evaluation: { ...completedEvaluation(), score: 95 } },
    ];
    const query = {
      select: vi.fn().mockReturnThis(), returns: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), range: vi.fn(), update: vi.fn(),
      then: (resolve: (result: unknown) => void) => resolve({ data: rows, count, error: null }),
    };
    vi.mocked(supabase.from).mockReturnValue(query as never);
    return query;
  }

  it('filters and ranks by validated evaluation before slicing without rewriting historical rows', async () => {
    const query = scoreQuery(3);
    const result = await repository.findPaginated({
      search: 'john', status: 'Screening', college: 'MIT', minScore: 80, sortBy: 'ai_score', limit: 1,
    });
    expect(result).toMatchObject({ candidates: [{ id: 2, ai_score: 92 }], total: 1, totalPages: 1 });
    expect(query.select).toHaveBeenCalledWith(CANDIDATE_DIRECTORY_COLUMNS, { count: 'exact' });
    expect(query.eq).toHaveBeenCalledWith('status', 'Screening');
    expect(query.eq).toHaveBeenCalledWith('college', 'MIT');
    expect(query.or).toHaveBeenCalled();
    expect(query.order).not.toHaveBeenCalledWith('ai_score', expect.anything());
    expect(query.range).not.toHaveBeenCalled();
    expect(query.update).not.toHaveBeenCalled();
  });

  it('ranks validated candidates first and retains unknown candidates in a neutral order', async () => {
    scoreQuery(3);
    const result = await repository.findPaginated({ sortBy: 'ai_score' });
    expect(result.candidates.map((candidate) => [candidate.id, candidate.ai_score]))
      .toEqual([[2, 92], [1, null], [3, null]]);
  });

  it('fails closed when the data API returns an incomplete result set', async () => {
    scoreQuery(4);
    await expect(repository.findPaginated({ minScore: 80 })).rejects.toThrow('Narrow the search');
  });

  it('should find candidate by ID', async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: mockCandidate, error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.findById(1);
    expect(result).toMatchObject({ id: mockCandidate.id, ai_score: null, intelligence_status: 'historical_unverified' });
    expect(mockQuery.eq).toHaveBeenCalledWith('id', 1);
  });

  it('should find candidates by multiple IDs', async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: [mockCandidate], error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.findByIds([1]);
    expect(result).toMatchObject([{ id: mockCandidate.id, ai_score: null, intelligence_status: 'historical_unverified' }]);
    expect(mockQuery.in).toHaveBeenCalledWith('id', [1]);
  });

  it('should create candidate', async () => {
    const mockQuery = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: mockCandidate, error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.create({ full_name: 'John Doe', email: 'john@example.com' });
    expect(result).toMatchObject({ id: mockCandidate.id, ai_score: null, intelligence_status: 'historical_unverified' });
  });

  it('should update candidate status', async () => {
    const mockQuery = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { ...mockCandidate, status: 'Interview Eligible' }, error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.updateStatus(1, 'Interview Eligible');
    expect(result.status).toBe('Interview Eligible');
  });

  it('should bulk update candidate statuses via updateStatusMany', async () => {
    const mockQuery = {
      update: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({
        data: [
          { ...mockCandidate, status: 'Shortlisted' },
          { id: 2, full_name: 'Jane Doe', status: 'Shortlisted' },
        ],
        error: null,
      }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    const result = await repository.updateStatusMany([1, 2], 'Shortlisted');
    expect(result).toHaveLength(2);
    expect(result[0].status).toBe('Shortlisted');
    expect(mockQuery.in).toHaveBeenCalledWith('id', [1, 2]);
  });

  it('should delete candidate by ID', async () => {
    const mockQuery = {
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 1 }, error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    await repository.delete(1);
    expect(mockQuery.eq).toHaveBeenCalledWith('id', 1);
    mockQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(repository.delete(2)).rejects.toThrow('Candidate not found.');
  });

  it('should clear all candidates table', async () => {
    const mockQuery = {
      delete: vi.fn().mockReturnThis(),
      not: vi.fn().mockResolvedValue({ error: null }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    await repository.deleteAll();
    expect(mockQuery.not).toHaveBeenCalledWith('id', 'is', null);
  });

  it('should throw error when database query fails', async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      then: (resolve: (result: unknown) => void) => resolve({ data: null, error: { message: 'DB connection error' } }),
    };
    (supabase.from as any).mockReturnValue(mockQuery);

    await expect(repository.findAll()).rejects.toThrow('Database error fetching candidates: DB connection error');
  });
});
