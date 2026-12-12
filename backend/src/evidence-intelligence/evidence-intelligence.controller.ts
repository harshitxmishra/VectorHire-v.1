import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { normalizeEvidenceSource } from '@/lib/evidence/source-normalization';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { readSessionToken } from '@/lib/workspaces/server-access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { entityId, evidenceModel, limitQuery, MINILM_MODEL, pathId, searchBody, storageVector } from './evidence-intelligence.contract';
import { EvidenceIntelligenceRepository } from './evidence-intelligence.repository';
import { EvidenceIntelligenceService } from './evidence-intelligence.service';
import { embedLocally } from './local-embedding';
import { read_file_chunk } from '@/lib/services/repo-interrogator';
import { extractTextFromBase64 } from '@/lib/services/resume-service';
import { localPrivateClient } from '@/lib/supabase/local-private-client';

const dossierQuery = z.object({ jobId: pathId.optional(), limit: limitQuery.optional() }).strict();
const questionsInput = z.object({ focus: z.string().trim().min(2).max(320), jobId: entityId.optional() }).strict();
const compareInput = z.object({
  candidateIds: z.array(entityId).min(2).max(6).refine((ids) => new Set(ids).size === ids.length),
}).strict();
const invalidationBody = z.strictObject({ chunkId: z.uuid(), model: evidenceModel });
const resumeInput = z.strictObject({ candidateId: entityId, jobId: entityId.optional(), documentId: z.uuid() });
const repositoryInput = z.strictObject({
  candidateId: entityId, jobId: entityId.optional(),
  owner: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),
  repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/),
  path: z.string().max(150).regex(/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/)
    .refine((path) => !path.split('/').some((part) => part === '.' || part === '..')),
  firstLine: z.number().int().min(1).max(100000).default(1),
});
const resumeJobInput = z.strictObject({
  idempotencyKey: z.uuid(), candidateId: entityId, jobId: entityId.optional(), documentId: z.uuid(),
});
const repositoryJobInput = z.strictObject({
  idempotencyKey: z.uuid(), candidateId: entityId, jobId: entityId.optional(),
  owner: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),
  repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/),
  commitSha: z.string().regex(/^[0-9a-f]{40}([0-9a-f]{24})?$/i),
  path: z.string().max(150).regex(/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/)
    .refine((path) => !path.split('/').some((part) => part === '.' || part === '..')),
  firstLine: z.number().int().min(1).max(100000).default(1),
});
const ingestionBody = z.object({
  candidateId: entityId,
  jobId: entityId.optional(),
  source: z.unknown(),
  generateEmbeddings: z.literal(true).optional(),
  embeddings: z.object({
    model: evidenceModel,
    vectors: z.array(z.array(z.number().finite().min(-10).max(10)).min(384).max(768)).min(1).max(32),
  }).strict().optional(),
}).strict().refine((input) => !(input.generateEmbeddings && input.embeddings));

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException('Invalid evidence parameters.');
  return result.data;
}

function requireLocalIntake() {
  if (!legacyOperationsAvailable() || process.env.VECTORHIRE_LOCAL_EVIDENCE_INGESTION !== 'true') {
    throw new ServiceUnavailableException('Evidence fixture ingestion is disabled.');
  }
}

function context(access: WorkspaceAccess | undefined, headers: Record<string, string | undefined>) {
  const token = readSessionToken(headers.authorization, headers.cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('evidence-intelligence')
export class EvidenceIntelligenceController {
  constructor(
    @Inject(EvidenceIntelligenceRepository) private readonly repository: EvidenceIntelligenceRepository,
    @Inject(EvidenceIntelligenceService) private readonly intelligence: EvidenceIntelligenceService,
  ) {}

  @Post('ingestion-jobs/resume')
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  async enqueueResume(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    if (process.env.VECTORHIRE_LOCAL_RESUME_EXTRACTION !== 'true') {
      throw new ServiceUnavailableException('Resume extraction is disabled.');
    }
    const scope = context(access, { authorization: headers.authorization });
    if (access.role !== 'owner' && access.role !== 'admin') throw new ForbiddenException('Workspace administrator required.');
    const request = parse(resumeJobInput, body);
    await this.repository.authorizeResume(scope, request.candidateId, request.jobId, request.documentId.toLowerCase());
    return this.repository.enqueueIngestion(scope, request.idempotencyKey, request.candidateId, request.jobId,
      { sourceType: 'resume', documentId: request.documentId.toLowerCase() });
  }

  @Post('ingestion-jobs/repository')
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  async enqueueRepository(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    if (process.env.VECTORHIRE_LOCAL_PUBLIC_GITHUB_INTAKE !== 'true') {
      throw new ServiceUnavailableException('Public repository collection is disabled.');
    }
    const scope = context(access, { authorization: headers.authorization });
    if (access.role !== 'owner' && access.role !== 'admin') throw new ForbiddenException('Workspace administrator required.');
    const request = parse(repositoryJobInput, body);
    // This scoped read verifies the subject before any public repository request is queued.
    await this.repository.missingEmbeddings(scope, request.candidateId, request.jobId, ['0'.repeat(64)]);
    return this.repository.enqueueIngestion(scope, request.idempotencyKey, request.candidateId, request.jobId, {
      sourceType: 'source_code', owner: request.owner, repository: request.repository,
      commitSha: request.commitSha.toLowerCase(), path: request.path, firstLine: request.firstLine,
    });
  }

  @Post('fixtures/resume')
  @Header('Cache-Control', 'private, no-store')
  async ingestResume(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    if (process.env.VECTORHIRE_LOCAL_RESUME_EXTRACTION !== 'true') {
      throw new ServiceUnavailableException('Resume extraction is disabled.');
    }
    const scope = context(access, { authorization: headers.authorization });
    if (access.role !== 'owner' && access.role !== 'admin') throw new ForbiddenException('Workspace administrator required.');
    const { candidateId, jobId, documentId } = parse(resumeInput, body);
    const id = documentId.toLowerCase();
    await this.repository.authorizeResume(scope, candidateId, jobId, id);
    let content: string;
    let digest: string;
    try {
      const { client } = localPrivateClient();
      const key = `${access.workspaceId}/candidates/${candidateId}/${id}`;
      const { data, error } = await client.storage.from('documents').download(key);
      if (error || !data || data.size < 5 || data.size > 5 * 1024 * 1024) throw new Error();
      const buffer = Buffer.from(await data.arrayBuffer());
      if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error();
      digest = createHash('sha256').update(buffer).digest('hex');
      content = await extractTextFromBase64(buffer.toString('base64'), 'application/pdf');
    } catch {
      throw new ServiceUnavailableException('Private PDF download or extraction failed.');
    }
    return this.ingestSource(scope, parse(ingestionBody, {
      candidateId, jobId, generateEmbeddings: true,
      source: { sourceType: 'resume', sourceKey: `document:${id}`, sourceRevision: `sha256:${digest}`,
        observedAt: new Date().toISOString(), content },
    }), id);
  }

  @Post('fixtures/repository')
  @Header('Cache-Control', 'private, no-store')
  async ingestRepository(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    if (process.env.VECTORHIRE_LOCAL_PUBLIC_GITHUB_INTAKE !== 'true') {
      throw new ServiceUnavailableException('Public repository collection is disabled.');
    }
    const scope = context(access, { authorization: headers.authorization });
    if (access.role !== 'owner' && access.role !== 'admin') throw new ForbiddenException('Workspace administrator required.');
    const { candidateId, jobId, owner, repository, commitSha, path, firstLine } = parse(repositoryInput, body);
    // Check candidate, job and fixture permissions before starting a collector.
    await this.repository.missingEmbeddings(scope, candidateId, jobId, ['0'.repeat(64)]);
    let collected: Awaited<ReturnType<typeof read_file_chunk>>;
    try {
      collected = await read_file_chunk(owner, repository, path, firstLine, firstLine + 39, commitSha);
    } catch {
      throw new ServiceUnavailableException('Pinned public repository excerpt is unavailable.');
    }
    return this.ingest(access, headers, {
      candidateId, jobId, generateEmbeddings: true,
      source: { sourceType: 'source_code', owner, repository, commitSha, path, firstLine,
        visibility: 'public', collectionStatus: 'complete', observedAt: new Date().toISOString(), content: collected.content },
    });
  }

  @Post('fixtures')
  @Header('Cache-Control', 'private, no-store')
  async ingest(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    const scope = context(access, { authorization: headers.authorization });
    const request = parse(ingestionBody, body);
    return this.ingestSource(scope, request);
  }

  private async ingestSource(scope: ReturnType<typeof context>, request: z.infer<typeof ingestionBody>, documentId?: string) {
    if (request.generateEmbeddings && scope.access.role !== 'owner' && scope.access.role !== 'admin') {
      throw new ForbiddenException('Embedding generation during intake requires a workspace administrator.');
    }
    let source: ReturnType<typeof normalizeEvidenceSource>;
    try { source = normalizeEvidenceSource(request.source); }
    catch { throw new BadRequestException('Invalid fixture source provenance or content.'); }
    const embeddings = request.embeddings;
    if (embeddings && (embeddings.vectors.length !== source.chunks.length || embeddings.vectors.some((vector) =>
      vector.length !== (embeddings.model === MINILM_MODEL ? 384 : 768) || !vector.some((value) => value !== 0)))) {
      throw new BadRequestException('Fixture embeddings do not match the source chunks and model.');
    }
    const digests = source.chunks.map(({ body }) => createHash('sha256').update(body).digest('hex'));
    const missingVectors = new Map<string, number[]>();
    if (request.generateEmbeddings) {
      const bodies = new Map(digests.map((digest, index) => [digest, source.chunks[index].body]));
      const missing = await this.repository.missingEmbeddings(scope, request.candidateId, request.jobId, [...bodies.keys()]);
      if (missing.length) {
        const vectors = await embedLocally(missing.map((digest) => bodies.get(digest)!));
        missing.forEach((digest, index) => missingVectors.set(digest, vectors[index]));
      }
    }
    return this.repository.ingest(scope, {
      candidateId: request.candidateId, jobId: request.jobId, sourceType: source.sourceType,
      sourceKey: source.sourceKey, sourceRef: source.sourceUrl ?? source.sourceKey, revision: source.sourceRevision,
      observedAt: source.observedAt, freshUntil: source.freshUntil,
      embeddingModel: request.generateEmbeddings ? MINILM_MODEL : embeddings?.model,
      requireIndexed: request.generateEmbeddings,
      documentId,
      chunks: source.chunks.map((chunk, index) => ({
        ...chunk, embedding: request.generateEmbeddings
          ? missingVectors.has(digests[index]) ? storageVector(missingVectors.get(digests[index])!, MINILM_MODEL) : undefined
          : embeddings && storageVector(embeddings.vectors[index], embeddings.model),
      })),
    });
  }

  @Post('fixtures/embeddings/invalidate')
  @Header('Cache-Control', 'private, no-store')
  async invalidateEmbedding(@CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown) {
    requireLocalIntake();
    const { chunkId, model } = parse(invalidationBody, body);
    const invalidated = await this.repository.invalidateEmbedding(context(access, { authorization }), chunkId, model);
    return { invalidated };
  }

  @Get('candidates/:candidateId/dossier')
  @Header('Cache-Control', 'private, no-store')
  dossier(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') candidateId: string, @Query() query: unknown) {
    const { jobId, limit = 12 } = parse(dossierQuery, query);
    return this.intelligence.dossier(context(access, headers), parse(pathId, candidateId), jobId, limit);
  }

  @Post('search')
  @Header('Cache-Control', 'private, no-store')
  search(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    return this.intelligence.search(context(access, headers), parse(searchBody, body));
  }

  @Post('candidates/:candidateId/interview-questions')
  @Header('Cache-Control', 'private, no-store')
  questions(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('candidateId') candidateId: string, @Body() body: unknown) {
    const { focus, jobId } = parse(questionsInput, body);
    return this.intelligence.questions(context(access, headers), parse(pathId, candidateId), focus, jobId);
  }

  @Post('jobs/:jobId/comparison')
  @Header('Cache-Control', 'private, no-store')
  comparison(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('jobId') jobId: string, @Body() body: unknown) {
    return this.intelligence.compare(context(access, headers), parse(pathId, jobId), parse(compareInput, body).candidateIds);
  }

  @Get('jobs/:jobId/candidates/:candidateId/match')
  @Header('Cache-Control', 'private, no-store')
  match(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('jobId') jobId: string, @Param('candidateId') candidateId: string) {
    return this.intelligence.compare(context(access, headers), parse(pathId, jobId), [parse(pathId, candidateId)]);
  }

  @Post('jobs/:jobId/candidates/:candidateId/prepare-evaluation')
  @Header('Cache-Control', 'private, no-store')
  prepare(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>,
    @Param('jobId') jobId: string, @Param('candidateId') candidateId: string) {
    return this.intelligence.prepare(context(access, headers), parse(pathId, jobId), parse(pathId, candidateId));
  }
}
