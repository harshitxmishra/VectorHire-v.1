import { createClient } from '@supabase/supabase-js';
import { ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { WORKSPACE_HEADER, type WorkspaceAccess } from '@/lib/workspaces/access';
import { CANDIDATE_SORTS, type CandidateReadPage, type CandidateDetail } from '@/lib/repositories/candidate-read-contract';

const boundedInt = (minimum: number, maximum: number) => z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.number().int().min(minimum).max(maximum));

export const candidateReadQuery = z.object({
  page: boundedInt(1, 1000).optional(),
  limit: boundedInt(1, 100).optional(),
  search: z.string().trim().max(120).optional(),
  status: z.string().trim().max(64).optional(),
  college: z.string().trim().max(160).optional(),
  minScore: boundedInt(0, 100).optional(),
  maxScore: boundedInt(0, 100).optional(),
  sortBy: z.enum(CANDIDATE_SORTS).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
}).strict().refine(({ minScore, maxScore }) => minScore === undefined || maxScore === undefined || minScore <= maxScore);

type ReadQuery = z.infer<typeof candidateReadQuery>;
type ReadContext = { access: WorkspaceAccess; token: string };

const nullableNumber = z.number().finite().nullable();
const nullableText = z.string().nullable();
const candidateSummary = z.object({
  id: z.number().int().positive(),
  full_name: z.string(),
  email: z.string(),
  college: nullableText,
  branch: nullableText,
  status: z.string(),
  test_code: nullableNumber,
  test_la: nullableNumber,
  ai_score: z.number().int().min(0).max(100).nullable(),
  created_at: z.string(),
});
const candidateDetail = candidateSummary.extend({ cgpa: nullableNumber, github: nullableText, parsing_status: nullableText });
const directory = z.object({ candidates: z.array(candidateSummary), total: z.number().int().nonnegative() });

const DETAIL_COLUMNS =
  'id, full_name, email, college, branch, status, test_code, test_la, created_at, cgpa, github, parsing_status, ai_score:validated_evaluation_score';

@Injectable()
export class CandidateReadRepository {
  private readonly logger = new Logger(CandidateReadRepository.name);

  private client({ access, token }: ReadContext) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new ServiceUnavailableException('Candidate reads are unavailable.');

    return createClient(url, key, {
      accessToken: async () => token,
      global: { headers: { [WORKSPACE_HEADER]: access.workspaceId } },
    });
  }

  private fail(operation: string, code: string): never {
    if (code === '42501') throw new ForbiddenException('Candidate access is unavailable for this workspace.');
    this.logger.warn({ event: 'candidate_read_failed', operation, code: /^[A-Z0-9]{5,12}$/.test(code) ? code : 'unknown' });
    throw new ServiceUnavailableException('Candidate reads are temporarily unavailable.');
  }

  async list(context: ReadContext, filters: ReadQuery): Promise<CandidateReadPage> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const { data, error } = await this.client(context).rpc('candidate_directory_v1', {
      p_page: page, p_limit: limit,
      p_search: filters.search ?? null, p_status: filters.status ?? null, p_college: filters.college ?? null,
      p_min_score: filters.minScore ?? null, p_max_score: filters.maxScore ?? null,
      p_sort: filters.sortBy ?? 'created_at', p_direction: filters.sortOrder ?? 'desc',
    });
    if (error) this.fail('list', error.code);
    const parsed = directory.safeParse(data);
    if (!parsed.success) this.fail('list', 'SHAPE');
    const { candidates, total } = parsed.data;
    if (candidates.length !== Math.min(limit, Math.max(0, total - (page - 1) * limit))) this.fail('list', 'SHAPE');
    return { candidates, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async detail(context: ReadContext, id: number): Promise<CandidateDetail | null> {
    const { data, error } = await this.client(context).from('candidates')
      .select(DETAIL_COLUMNS)
      .eq('workspace_id', context.access.workspaceId)
      .eq('id', id)
      .maybeSingle()
      .returns<CandidateDetail>();
    if (error) this.fail('detail', error.code);
    if (data === null) return null;
    const parsed = candidateDetail.safeParse(data);
    if (!parsed.success) this.fail('detail', 'SHAPE');
    return parsed.data;
  }
}
