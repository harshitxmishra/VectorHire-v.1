import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';
import { storageVector, storedEvidenceHit, type EvidenceSearch } from './evidence-intelligence.contract';
import { asyncJobStatus } from '../async-jobs/async-jobs.contract';

const hits = z.array(storedEvidenceHit).max(50);
const ingestConfirmation = z.object({
  source_id: z.uuid(),
  version_id: z.uuid(),
  chunk_ids: z.array(z.uuid()).min(1),
  created: z.boolean(),
  current: z.boolean(),
});

export type EvidenceIngestion = {
  candidateId: number;
  jobId?: number;
  sourceType: string;
  sourceKey: string;
  sourceRef: string;
  observedAt: string;
  freshUntil: string;
  revision: string;
  embeddingModel?: string;
  requireIndexed?: boolean;
  documentId?: string;
  chunks: { body: string; chunkIndex: number; locator?: string | null; embedding?: number[] }[];
};

@Injectable()
export class EvidenceIntelligenceRepository {
  private async query<T>(
    context: WorkspaceReadContext, rpc: string, params: Record<string, unknown>, schema: z.ZodType<T>,
  ): Promise<T> {
    const { data, error } = await workspaceReadClient(context).rpc(rpc, params);
    if (error?.code === '42501') throw new ForbiddenException('Evidence access denied.');
    if (error?.code === 'P0002') throw new NotFoundException('Evidence resource not found.');
    if (error?.code === '22023' || error?.code === '22P02') throw new BadRequestException('Invalid evidence request.');
    if (error?.code === '23505' || error?.code === '40001') throw new ConflictException('Evidence input conflicts with a recorded version.');
    const result = schema.safeParse(data);
    if (!error && result.success) return result.data;
    throw new ServiceUnavailableException('Evidence is temporarily unavailable.');
  }

  search(context: WorkspaceReadContext, search: EvidenceSearch) {
    const queryEmbedding = search.queryEmbedding && search.model
      ? JSON.stringify(storageVector(search.queryEmbedding, search.model)) : null;
    return this.query(context, 'phase_e_retrieve_v1', {
      p_query: search.query, p_candidate: search.candidateId ?? null, p_job: search.jobId ?? null,
      p_source_types: search.sourceTypes ?? null, p_mode: search.mode, p_model: search.model ?? null,
      p_query_embedding: queryEmbedding, p_limit: search.limit,
    }, hits);
  }

  dossier(context: WorkspaceReadContext, candidateId: number, jobId: number | undefined, limit: number) {
    return this.query(context, 'phase_e_candidate_evidence_v1', {
      p_candidate: candidateId, p_job: jobId ?? null, p_limit: limit,
    }, hits);
  }

  invalidateEmbedding(context: WorkspaceReadContext, chunkId: string, model: string) {
    return this.query(context, 'phase_e_invalidate_embedding_v1', { p_chunk: chunkId, p_model: model }, z.boolean());
  }

  missingEmbeddings(context: WorkspaceReadContext, candidateId: number, jobId: number | undefined, digests: string[]) {
    return this.query(context, 'phase_e_missing_embeddings_v1', {
      p_candidate: candidateId, p_job: jobId ?? null, p_digests: digests,
    }, z.array(z.string()).max(digests.length).refine((values) => values.every((value) => digests.includes(value))));
  }

  authorizeResume(context: WorkspaceReadContext, candidateId: number, jobId: number | undefined, documentId: string) {
    return this.query(context, 'phase_e_authorize_resume_v1', {
      p_candidate: candidateId, p_job: jobId ?? null, p_document: documentId,
    }, z.literal(true));
  }

  enqueueIngestion(context: WorkspaceReadContext, requestId: string, candidateId: number, jobId: number | undefined,
    source: Record<string, unknown>) {
    return this.query(context, 'enqueue_evidence_ingestion_v1', {
      p_request: requestId, p_candidate: candidateId, p_job: jobId ?? null, p_input: source,
    }, asyncJobStatus);
  }

  ingest(context: WorkspaceReadContext, source: EvidenceIngestion) {
    const rpc = source.documentId ? 'phase_e_ingest_resume_v1' : source.requireIndexed ? 'phase_e_ingest_indexed_v1' : 'phase_e_ingest_v1';
    return this.query(context, rpc, {
      p_candidate: source.candidateId, p_job: source.jobId ?? null, p_source_type: source.sourceType,
      p_source_key: source.sourceKey, p_source_ref: source.sourceRef, p_revision: source.revision,
      p_observed_at: source.observedAt, p_fresh_until: source.freshUntil, p_model: source.embeddingModel ?? null,
      ...(source.documentId ? { p_document: source.documentId } : {}),
      p_chunks: source.chunks.map(({ body, chunkIndex, locator, embedding }) => ({
        body, chunk_index: chunkIndex, locator: locator ?? null, ...(embedding ? { embedding } : {}),
      })),
    }, ingestConfirmation);
  }
}
