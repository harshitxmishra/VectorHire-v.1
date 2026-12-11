import { BadRequestException, Body, Controller, Get, Header, Headers, Inject, Param, Patch, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { readSessionToken } from '@/lib/workspaces/server-access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RecruitmentWriteRepository } from './recruitment-write.repository';

const entityId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const pathId = z.string().regex(/^[1-9][0-9]{0,15}$/).transform(Number).pipe(entityId);
const version = z.number().int().positive().max(999999999);
const shortText = z.string().trim().min(1).max(160);
const candidate = z.object({
  full_name: shortText,
  email: z.email().max(254),
  college: shortText.nullable().optional(),
  branch: shortText.nullable().optional(),
  cgpa: z.number().min(0).max(10).nullable().optional(),
  github: z.string().max(240).regex(/^https:\/\/github\.com\/[a-z0-9-]+\/?$/i).nullable().optional(),
}).strict();
const scores = z.object({
  test_code: z.number().min(0).max(100).nullable().optional(),
  test_la: z.number().min(0).max(100).nullable().optional(),
}).strict();
const status = z.enum(['Applied', 'Reviewing', 'Shortlisted', 'Rejected']);
const job = z.object({ title: shortText, requirements: z.string().trim().min(1).max(12000) }).strict();
const requestId = z.uuid();
const revision = { requestId, expectedVersion: version };
const archive = z.object(revision).strict();
const parseCreateCandidate = z.object({ requestId, candidate }).strict();
const parseUpdateCandidate = z.object({ ...revision, changes: candidate.partial().refine(nonempty) }).strict();
const parseCandidateStatus = z.object({ ...revision, status }).strict();
const parseCreateJob = z.object({ requestId, job }).strict();
const parseUpdateJob = z.object({ ...revision, changes: job.partial().refine(nonempty) }).strict();
const parseDatasetImport = z.object({
  requestId, datasetName: shortText, rows: z.array(candidate.extend(scores.shape)).min(1).max(500),
}).strict();
const parseBulkStatuses = z.object({
  requestId, rows: z.array(z.object({ id: entityId, expectedVersion: version, changes: z.object({ status }).strict() }).strict()).min(1).max(100),
}).strict();
const parseBulkScores = z.object({
  requestId, rows: z.array(z.object({ id: entityId, expectedVersion: version, changes: scores.refine(nonempty) }).strict()).min(1).max(100),
}).strict();
const parseApproval = z.object({
  ...revision, action: z.enum(['assessment','outreach','calendar','offer']),
  payload: z.record(z.string(), z.json()).refine((input) => Buffer.byteLength(JSON.stringify(input), 'utf8') <= 16384),
}).strict();

function nonempty(input: object): boolean {
  return Object.keys(input).length > 0;
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException('Invalid recruitment mutation parameters.');
  return result.data;
}

function context(access: WorkspaceAccess | undefined, authorization?: string, cookie?: string) {
  const token = readSessionToken(authorization, cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('recruitment-writes')
export class RecruitmentWriteController {
  constructor(@Inject(RecruitmentWriteRepository) private readonly repository: RecruitmentWriteRepository) {}

  @Get('candidates/:id')
  @Header('Cache-Control', 'private, no-store')
  candidate(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    return this.repository.snapshot(context(access, authorization, cookie), 'candidate', parse(pathId,id));
  }

  @Get('jobs/:id')
  @Header('Cache-Control', 'private, no-store')
  job(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    return this.repository.snapshot(context(access, authorization, cookie), 'job', parse(pathId,id));
  }

  @Get('datasets/:id')
  @Header('Cache-Control', 'private, no-store')
  dataset(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    return this.repository.snapshot(context(access, authorization, cookie), 'dataset', parse(pathId,id));
  }

  @Post('candidates')
  @Header('Cache-Control', 'private, no-store')
  createCandidate(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const data = parse(parseCreateCandidate,body);
    return this.repository.execute(context(access,authorization), 'candidate.create', data.requestId, data.candidate);
  }

  @Patch('candidates/:id')
  @Header('Cache-Control', 'private, no-store')
  updateCandidate(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(parseUpdateCandidate,body);
    return this.repository.execute(context(access,authorization), 'candidate.update', data.requestId, data.changes, parse(pathId,id), data.expectedVersion);
  }

  @Post('candidates/:id/status')
  @Header('Cache-Control', 'private, no-store')
  candidateStatus(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(parseCandidateStatus,body);
    return this.repository.execute(context(access,authorization), 'candidate.status', data.requestId, { status: data.status }, parse(pathId,id), data.expectedVersion);
  }

  @Post('candidates/:id/archive')
  @Header('Cache-Control', 'private, no-store')
  archiveCandidate(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(archive,body);
    return this.repository.execute(context(access,authorization), 'candidate.archive', data.requestId, {}, parse(pathId,id), data.expectedVersion);
  }

  @Post('candidates/bulk-status')
  @Header('Cache-Control', 'private, no-store')
  bulkStatus(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const data = parse(parseBulkStatuses,body);
    return this.repository.execute(context(access,authorization), 'candidate.bulk_status', data.requestId, { rows: data.rows });
  }

  @Post('candidates/bulk-tests')
  @Header('Cache-Control', 'private, no-store')
  bulkTests(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const data = parse(parseBulkScores,body);
    return this.repository.execute(context(access,authorization), 'candidate.bulk_tests', data.requestId, { rows: data.rows });
  }

  @Post('jobs')
  @Header('Cache-Control', 'private, no-store')
  createJob(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const data = parse(parseCreateJob,body);
    return this.repository.execute(context(access,authorization), 'job.create', data.requestId, data.job);
  }

  @Patch('jobs/:id')
  @Header('Cache-Control', 'private, no-store')
  updateJob(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(parseUpdateJob,body);
    return this.repository.execute(context(access,authorization), 'job.update', data.requestId, data.changes, parse(pathId,id), data.expectedVersion);
  }

  @Post('jobs/:id/archive')
  @Header('Cache-Control', 'private, no-store')
  archiveJob(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(archive,body);
    return this.repository.execute(context(access,authorization), 'job.archive', data.requestId, {}, parse(pathId,id), data.expectedVersion);
  }

  @Post('datasets/import')
  @Header('Cache-Control', 'private, no-store')
  importDataset(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const data = parse(parseDatasetImport,body);
    return this.repository.execute(context(access,authorization), 'dataset.import', data.requestId, { datasetName: data.datasetName, rows: data.rows });
  }

  @Post('datasets/:id/archive')
  @Header('Cache-Control', 'private, no-store')
  archiveDataset(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(archive,body);
    return this.repository.execute(context(access,authorization), 'dataset.archive', data.requestId, {}, parse(pathId,id), data.expectedVersion);
  }

  @Post('candidates/:id/approvals')
  @Header('Cache-Control', 'private, no-store')
  approveAction(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string, @Body() body: unknown) {
    const data = parse(parseApproval,body);
    return this.repository.execute(context(access,authorization), 'approval.create', data.requestId,
      { action: data.action, payload: data.payload }, parse(pathId,id), data.expectedVersion);
  }
}
