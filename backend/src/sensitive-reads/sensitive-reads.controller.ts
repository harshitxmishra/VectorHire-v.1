import {
  BadRequestException, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, Res, UnauthorizedException,
  Body, ForbiddenException, UseInterceptors, UploadedFile, ServiceUnavailableException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID, createHash } from 'node:crypto';
import type { Response } from 'express';
import Papa from 'papaparse';
import { z } from 'zod';
import { readSessionToken } from '@/lib/workspaces/server-access';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SensitiveReadsRepository } from './sensitive-reads.repository';
import { StorageService } from '../storage/storage.service';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

function requireLocalDocumentIntake() {
  if (!legacyOperationsAvailable() || process.env.VECTORHIRE_LOCAL_RESUME_EXTRACTION !== 'true') {
    throw new ServiceUnavailableException('Private document intake is disabled.');
  }
}

const integer = (min: number, max: number) => z.string().regex(/^[0-9]+$/).transform(Number)
  .pipe(z.number().int().min(min).max(max));
const id = integer(1, Number.MAX_SAFE_INTEGER);
const datasetQuery = z.object({ before: id.optional(), limit: integer(1, 50).optional() }).strict();
const exportQuery = z.object({ after: integer(0, Number.MAX_SAFE_INTEGER).optional(), limit: integer(1, 500).optional() }).strict();
const documentsQuery = z.object({ before: z.uuid().optional() }).strict();
const csvColumns = ['id', 'full_name', 'email', 'college', 'branch', 'recorded_pipeline_stage', 'validated_ai_score'];
const formulaPrefix = /^[=+@\-\t\r\n＝＋－＠]|^[\p{White_Space}\uFEFF]+[=+@\-\t\r\n＝＋－＠]/u;

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new BadRequestException('Invalid sensitive read parameters.');
  return parsed.data;
}

function context(access: WorkspaceAccess | undefined, headers: Record<string, string | undefined>) {
  const token = readSessionToken(headers.authorization, headers.cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('sensitive-reads')
export class SensitiveReadsController {
  constructor(
    @Inject(SensitiveReadsRepository) private readonly repository: SensitiveReadsRepository,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  @Post('candidates/:candidateId/documents/resume')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  async uploadResume(
    @CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') rawCandidateId: string, @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
  ) {
    requireLocalDocumentIntake();
    if (!access || !['owner', 'admin'].includes(access.role)) throw new ForbiddenException('Workspace administrator required.');
    const candidateId = parse(id, rawCandidateId);
    if (!file || file.mimetype !== 'application/pdf' || file.buffer.length < 5 || file.buffer.length > 5 * 1024 * 1024
      || file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new BadRequestException('Upload a valid PDF up to 5 MiB.');
    const scope = context(access, headers);
    const documentId = randomUUID();
    const key = `${access.workspaceId}/candidates/${candidateId}/${documentId}`;
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    await this.repository.reserveDocument(scope, candidateId, documentId, file.buffer.length, digest);
    try {
      await this.storage.storePrivateSupabaseDocument(key, file.buffer);
      await this.repository.completeDocumentUpload(scope, documentId);
      return { id: documentId, candidateId, state: 'available' as const, sha256: digest };
    } catch {
      // If storage succeeded but the durable completion failed, revoke and queue
      // cleanup. If the RPC is unavailable the object remains private and unlinked.
      try { await this.repository.revokeDocument(scope, candidateId, documentId); } catch { /* private orphan for operator cleanup */ }
      throw new ServiceUnavailableException('Private resume upload did not complete. Retry with a new upload.');
    }
  }

  @Post('candidates/:candidateId/documents/:documentId/revoke')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  revokeDocument(
    @CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') rawCandidateId: string, @Param('documentId') rawDocumentId: string,
  ) {
    requireLocalDocumentIntake();
    if (!access || !['owner', 'admin'].includes(access.role)) throw new ForbiddenException('Workspace administrator required.');
    return this.repository.revokeDocument(context(access, headers), parse(id, rawCandidateId), parse(z.uuid(), rawDocumentId));
  }

  @Get('datasets')
  @Header('Cache-Control', 'private, no-store')
  datasets(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Query() query: unknown) {
    const { before = null, limit = 20 } = parse(datasetQuery, query);
    return this.repository.listDatasets(context(access, headers), before, limit);
  }

  @Post('candidate-export')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="candidates.csv"')
  @Header('X-Content-Type-Options', 'nosniff')
  async export(
    @CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Query() query: unknown, @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const { after = 0, limit = 250 } = parse(exportQuery, query);
    const page = await this.repository.exportCandidates(context(access, headers), after, limit);
    if (page.nextAfter !== null) response.setHeader('X-Next-After', String(page.nextAfter));
    return Papa.unparse({ fields: csvColumns, data: page.rows }, { escapeFormulae: formulaPrefix });
  }

  @Get('candidates/:candidateId/documents')
  @Header('Cache-Control', 'private, no-store')
  documents(
    @CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') rawCandidateId: string, @Query() query: unknown,
  ) {
    const { before = null } = parse(documentsQuery, query);
    return this.repository.listDocuments(context(access, headers), parse(id, rawCandidateId), before);
  }

  @Post('candidates/:candidateId/documents/:documentId/link')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  documentLink(
    @CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') rawCandidateId: string, @Param('documentId') rawDocumentId: string,
  ) {
    return this.repository.signDocument(context(access, headers), parse(id, rawCandidateId), parse(z.uuid(), rawDocumentId));
  }
}
