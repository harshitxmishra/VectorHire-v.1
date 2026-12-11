import { BadRequestException, Controller, Get, Header, Headers, Inject, Param, Query, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { readSessionToken } from '@/lib/workspaces/server-access';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RecruitmentReadRepository } from './recruitment-read.repository';

const integerParameter = (max: number) => z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.number().int().min(1).max(max));
const pagination = { page: integerParameter(1000).optional(), limit: integerParameter(100).optional() };
const candidateId = integerParameter(Number.MAX_SAFE_INTEGER);
const jobFilters = z.object({ ...pagination, search: z.string().trim().max(120).optional() }).strict();
const interviewFilters = z.object({
  ...pagination, candidateId: candidateId.optional(), status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
}).strict();
const timelineFilters = z.object({ ...pagination, candidateId: candidateId.optional() }).strict();

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) throw new BadRequestException('Invalid recruitment read parameters.');
  return result.data;
}

function context(access: WorkspaceAccess | undefined, headers: Record<string, string | undefined>) {
  const token = readSessionToken(headers.authorization, headers.cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('recruitment-reads')
export class RecruitmentReadController {
  constructor(@Inject(RecruitmentReadRepository) private readonly repository: RecruitmentReadRepository) {}

  @Get('jobs')
  @Header('Cache-Control', 'private, no-store')
  jobs(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Query() input: unknown) {
    const { page = 1, limit = 20, search } = parse(jobFilters, input);
    return this.repository.jobs(context(access, headers), { page, limit }, search);
  }

  @Get('jobs/:id')
  @Header('Cache-Control', 'private, no-store')
  job(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Param('id') raw: string) {
    return this.repository.job(context(access, headers), parse(candidateId, raw));
  }

  @Get('interviews')
  @Header('Cache-Control', 'private, no-store')
  interviews(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Query() input: unknown) {
    const { page = 1, limit = 20, status, candidateId } = parse(interviewFilters, input);
    return this.repository.interviews(context(access, headers), { page, limit }, status, candidateId);
  }

  @Get('timeline')
  @Header('Cache-Control', 'private, no-store')
  timeline(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Query() input: unknown) {
    const { page = 1, limit = 20, candidateId } = parse(timelineFilters, input);
    return this.repository.timeline(context(access, headers), { page, limit }, candidateId);
  }

  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  overview(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Query() input: unknown) {
    parse(z.object({}).strict(), input);
    return this.repository.overview(context(access, headers));
  }
}
