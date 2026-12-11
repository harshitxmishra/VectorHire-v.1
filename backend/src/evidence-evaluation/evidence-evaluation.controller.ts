import { BadRequestException, Body, Controller, Get, Header, Headers, Inject, Param, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { readSessionToken } from '@/lib/workspaces/server-access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { EvidenceEvaluationRepository } from './evidence-evaluation.repository';
import { evaluationSubmission, pathId, reviewSubmission, rubricSubmission } from './evidence-evaluation.schema';

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new BadRequestException('Invalid evidence evaluation request.');
  return parsed.data;
}

function context(access: WorkspaceAccess | undefined, authorization?: string, cookie?: string) {
  const token = readSessionToken(authorization, cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('evidence-evaluations')
export class EvidenceEvaluationController {
  constructor(@Inject(EvidenceEvaluationRepository) private readonly repository: EvidenceEvaluationRepository) {}

  @Get('jobs/:jobId/rubric')
  @Header('Cache-Control', 'private, no-store')
  rubric(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('jobId') job: string) {
    return this.repository.rubric(context(access, authorization, cookie), parse(pathId, job));
  }

  @Post('jobs/:jobId/rubric')
  @Header('Cache-Control', 'private, no-store')
  saveRubric(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('jobId') job: string, @Body() body: unknown) {
    return this.repository.saveRubric(context(access, authorization), parse(pathId, job), parse(rubricSubmission, body).criteria);
  }

  @Get('jobs/:jobId/candidates/:candidateId')
  @Header('Cache-Control', 'private, no-store')
  latest(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('jobId') job: string, @Param('candidateId') candidate: string) {
    return this.repository.latest(context(access, authorization, cookie), parse(pathId, job), parse(pathId, candidate));
  }

  @Post('jobs/:jobId/candidates/:candidateId')
  @Header('Cache-Control', 'private, no-store')
  create(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('jobId') job: string, @Param('candidateId') candidate: string, @Body() body: unknown) {
    return this.repository.create(context(access, authorization), parse(pathId, job), parse(pathId, candidate),
      parse(evaluationSubmission, body));
  }

  @Get(':evaluationId')
  @Header('Cache-Control', 'private, no-store')
  read(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('evaluationId') id: string) {
    return this.repository.read(context(access, authorization, cookie), parse(z.uuid(), id));
  }

  @Post(':evaluationId/reviews')
  @Header('Cache-Control', 'private, no-store')
  review(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('evaluationId') id: string, @Body() body: unknown) {
    return this.repository.review(context(access, authorization), parse(z.uuid(), id), parse(reviewSubmission, body).decision);
  }
}
