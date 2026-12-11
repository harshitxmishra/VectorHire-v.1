import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, Inject, Param, Post, Query, ServiceUnavailableException, UnauthorizedException,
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

const dossierQuery = z.object({ jobId: pathId.optional(), limit: limitQuery.optional() }).strict();
const questionsInput = z.object({ focus: z.string().trim().min(2).max(320), jobId: entityId.optional() }).strict();
const compareInput = z.object({
  candidateIds: z.array(entityId).min(2).max(6).refine((ids) => new Set(ids).size === ids.length),
}).strict();
const invalidationBody = z.strictObject({ chunkId: z.uuid(), model: evidenceModel });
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

  @Post('fixtures')
  @Header('Cache-Control', 'private, no-store')
  async ingest(@CurrentUser() access: WorkspaceAccess, @Headers() headers: Record<string, string | undefined>, @Body() body: unknown) {
    requireLocalIntake();
    const scope = context(access, { authorization: headers.authorization });
    const request = parse(ingestionBody, body);
    if (request.generateEmbeddings && access.role !== 'owner' && access.role !== 'admin') {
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
