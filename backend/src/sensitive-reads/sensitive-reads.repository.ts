import {
  ForbiddenException, Inject, Injectable, Logger, NotFoundException, PayloadTooLargeException, ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { isIncompatibleWorkspaceSchema, WORKSPACE_SCHEMA_UNAVAILABLE } from '@/lib/workspaces/database-error';
import { localPrivateClient } from '@/lib/supabase/local-private-client';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';
import type {
  DatasetSummaryPage, DocumentDownloadLink, DocumentSummaryPage,
} from '@/lib/repositories/sensitive-read-contract';

const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const candidateExportRow = z.object({
  id: positiveId, full_name: z.string(), email: z.string(), college: z.string().nullable(),
  branch: z.string().nullable(), recorded_pipeline_stage: z.string(),
  validated_ai_score: z.number().int().min(0).max(100).nullable(),
});
const exportPage = z.object({ rows: z.array(candidateExportRow).max(500), nextAfter: positiveId.nullable() });
const datasets = z.object({
  rows: z.array(z.object({
    id: positiveId, created_at: z.string(), dataset_name: z.string(), mode: z.enum(['append', 'replace']),
    total_candidates: z.number().int().nonnegative(), archived_at: z.string().nullable(),
  })).max(50),
  nextBefore: positiveId.nullable(),
});
const documents = z.object({
  rows: z.array(z.object({ id: z.uuid(), kind: z.enum(['resume', 'supporting_document']), created_at: z.string() })).max(50),
  nextBefore: z.uuid().nullable(),
});
const documentReservation = z.strictObject({ id: z.uuid(), state: z.enum(['uploading', 'available']) });
const documentRevocation = z.strictObject({ id: z.uuid(), state: z.enum(['cleanup_pending', 'deleted']), cleanupRequired: z.boolean() });
const SIGNED_URL_SECONDS = 60;

@Injectable()
export class PrivateDocumentSigner {
  async createDownloadLink(workspaceId: string, candidateId: number, documentId: string): Promise<DocumentDownloadLink> {
    const { client, url } = localPrivateClient();
    // Never sign a key supplied by the browser or found in a legacy URL.
    const key = [workspaceId, 'candidates', candidateId, documentId].join('/');
    const { data, error } = await client.storage.from('documents')
      .createSignedUrl(key, SIGNED_URL_SECONDS, { download: true });
    if (error || !data?.signedUrl) throw new Error('Private document link unavailable');
    const signedUrl = new URL(data.signedUrl);
    if (signedUrl.origin !== new URL(url).origin
      || signedUrl.pathname !== '/storage/v1/object/sign/documents/' + key) {
      throw new Error('Private document link unavailable');
    }
    return { url: signedUrl.href, expiresIn: SIGNED_URL_SECONDS };
  }
}

@Injectable()
export class SensitiveReadsRepository {
  private readonly logger = new Logger(SensitiveReadsRepository.name);

  constructor(@Inject(PrivateDocumentSigner) private readonly signer: PrivateDocumentSigner) {}

  private async read<T>(
    context: WorkspaceReadContext, operation: string, args: Record<string, unknown>, schema: z.ZodType<T>,
  ): Promise<T> {
    const { data, error } = await workspaceReadClient(context).rpc(operation, args);
    if (isIncompatibleWorkspaceSchema(error?.code)) {
      this.logger.warn({ event: 'workspace_schema_unavailable', operation, code: error?.code });
      throw new ServiceUnavailableException(WORKSPACE_SCHEMA_UNAVAILABLE);
    }
    if (error?.code === '42501') throw new ForbiddenException('Workspace access denied.');
    if (error?.code === 'P0002') throw new NotFoundException('Resource not found.');
    if (error?.code === '54000') throw new PayloadTooLargeException('Request a smaller export batch.');
    const parsed = schema.safeParse(data);
    if (!error && parsed.success) return parsed.data;
    this.logger.warn({ event: 'sensitive_read_failed', operation });
    throw new ServiceUnavailableException('Sensitive reads are temporarily unavailable.');
  }

  listDatasets(context: WorkspaceReadContext, before: number | null, limit: number): Promise<DatasetSummaryPage> {
    return this.read(context, 't2c_dataset_page_v1', { p_before: before, p_limit: limit }, datasets);
  }

  exportCandidates(context: WorkspaceReadContext, after: number, limit: number) {
    return this.read(context, 't2c_export_candidates_v1', { p_after: after, p_limit: limit }, exportPage);
  }

  listDocuments(context: WorkspaceReadContext, candidateId: number, before: string | null): Promise<DocumentSummaryPage> {
    return this.read(context, 't2c_candidate_documents_v1', { p_candidate: candidateId, p_before: before }, documents);
  }

  reserveDocument(context: WorkspaceReadContext, candidateId: number, documentId: string, size: number, digest: string) {
    return this.read(context, 'reserve_candidate_document_v1', {
      p_candidate: candidateId, p_document: documentId, p_kind: 'resume', p_size: size, p_sha256: digest,
    }, documentReservation);
  }

  completeDocumentUpload(context: WorkspaceReadContext, documentId: string) {
    return this.read(context, 'complete_candidate_document_upload_v1', { p_document: documentId }, z.literal(true));
  }

  revokeDocument(context: WorkspaceReadContext, candidateId: number, documentId: string) {
    return this.read(context, 'revoke_candidate_document_v1', { p_candidate: candidateId, p_document: documentId }, documentRevocation);
  }

  async signDocument(context: WorkspaceReadContext, candidateId: number, documentId: string) {
    const canonicalId = documentId.toLowerCase();
    await this.read(context, 't2c_authorize_document_link_v1',
      { p_candidate: candidateId, p_document: canonicalId }, z.literal(true));
    try {
      return await this.signer.createDownloadLink(context.access.workspaceId, candidateId, canonicalId);
    } catch {
      this.logger.warn({ event: 'document_link_signing_failed' });
      throw new ServiceUnavailableException('Document download is temporarily unavailable.');
    }
  }
}
