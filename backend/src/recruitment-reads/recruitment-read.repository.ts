import { ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { isIncompatibleWorkspaceSchema, WORKSPACE_SCHEMA_UNAVAILABLE } from '@/lib/workspaces/database-error';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';
import type { JobDetail, ReadPage, RecruitmentOverview } from '@/lib/repositories/recruitment-read-contract';

export type Pagination = { page: number; limit: number };

const count = z.number().int().nonnegative();
const id = count.positive();
const date = z.string();
const job = z.object({ id, title: z.string(), created_at: date });
const jobDetail = job.extend({ requirements: z.string() });
const interview = z.object({
  id, candidate_id: id, scheduled_date: date, duration_minutes: count, status: z.string(),
});
const timeline = z.object({ id, candidate_id: id, created_at: date, event_type: z.string() });
const overview = z.object({
  candidates: z.object({
    total: count, hired: count, shortlisted: count, pending: count, interview_stage: count,
    assessment_stage: count, assessment_completed_stage: count, offer_stage: count,
    validated: count, average_score: z.number().min(0).max(100).nullable(), average_cgpa: z.number().nullable(),
    score_at_least_70: count, score_at_least_80: count, score_90: count, score_80: count,
    score_70: count, score_below_70: count,
  }),
  interviews: z.object({ total: count, upcoming: count, next_seven_days: count }),
  jobs: count,
  colleges: z.array(z.object({ college: z.string(), total: count, shortlisted: count })).max(12),
});

type DatabaseResult = { data: unknown; error: { code: string } | null };

@Injectable()
export class RecruitmentReadRepository {
  private readonly logger = new Logger(RecruitmentReadRepository.name);

  private fail(operation: string, code: string): never {
    if (code === 'P0002') throw new NotFoundException('Candidate not found.');
    if (isIncompatibleWorkspaceSchema(code)) {
      this.logger.warn({ event: 'workspace_schema_unavailable', operation, code: code });
      throw new ServiceUnavailableException(WORKSPACE_SCHEMA_UNAVAILABLE);
    }
    if (code === '42501') throw new ForbiddenException('Recruitment access is unavailable for this workspace.');
    this.logger.warn({ event: 'recruitment_read_failed', operation, code: /^[A-Z0-9]{5,12}$/.test(code) ? code : 'unknown' });
    throw new ServiceUnavailableException('Recruitment reads are temporarily unavailable.');
  }

  private parse<T>(operation: string, result: DatabaseResult, schema: z.ZodType<T>): T {
    if (result.error) this.fail(operation, result.error.code);
    const parsed = schema.safeParse(result.data);
    if (!parsed.success) this.fail(operation, 'SHAPE');
    return parsed.data;
  }

  private async page<T>(
    context: WorkspaceReadContext, resource: 'jobs' | 'interviews' | 'timeline', schema: z.ZodType<T>,
    pagination: Pagination, filters: { search?: string; status?: string; candidateId?: number },
  ): Promise<ReadPage<T>> {
    const result = await workspaceReadClient(context).rpc('recruitment_page_v1', {
      p_resource: resource, p_page: pagination.page, p_limit: pagination.limit,
      p_search: filters.search ?? null, p_status: filters.status ?? null, p_candidate: filters.candidateId ?? null,
    });
    const { rows, total } = this.parse(resource, result, z.object({ rows: z.array(schema), total: count }));
    const offset = (pagination.page - 1) * pagination.limit;
    if (rows.length !== Math.min(pagination.limit, Math.max(0, total - offset))) this.fail(resource, 'SHAPE');
    return { rows, total, ...pagination };
  }

  jobs(context: WorkspaceReadContext, pagination: Pagination, search?: string) {
    return this.page(context, 'jobs', job, pagination, { search });
  }

  async job(context: WorkspaceReadContext, jobId: number): Promise<JobDetail> {
    const result = await workspaceReadClient(context).from('job_descriptions').select('id,title,created_at,requirements')
      .eq('workspace_id', context.access.workspaceId).eq('id', jobId).maybeSingle();
    const record = this.parse('job', result, jobDetail.nullable());
    if (!record) throw new NotFoundException('Job not found.');
    return { ...record, matchAvailability: 'versioned_results_required' };
  }

  interviews(context: WorkspaceReadContext, pagination: Pagination, status?: string, candidateId?: number) {
    return this.page(context, 'interviews', interview, pagination, { status, candidateId });
  }

  timeline(context: WorkspaceReadContext, pagination: Pagination, candidateId?: number) {
    return this.page(context, 'timeline', timeline, pagination, { candidateId });
  }

  async overview(context: WorkspaceReadContext): Promise<RecruitmentOverview> {
    const result = await workspaceReadClient(context).rpc('recruitment_overview_v1');
    return this.parse('overview', result, overview);
  }
}
