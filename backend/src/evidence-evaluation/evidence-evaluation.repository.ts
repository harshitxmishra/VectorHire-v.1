import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { EvidenceCriterion, EvidenceEvaluation, EvidenceEvaluationSubmission, EvidenceReviewDecision, JobEvidenceRubric } from '@/lib/evidence/evaluation';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';
import { evaluationResponse, rubricResponse } from './evidence-evaluation.schema';

@Injectable()
export class EvidenceEvaluationRepository {
  private readonly logger = new Logger(EvidenceEvaluationRepository.name);

  private unavailable(operation: string, code: string): never {
    if (code === '42501') throw new ForbiddenException('Evidence evaluation permission denied.');
    if (code === '22023' || code === '22P02') throw new BadRequestException('Invalid evaluation input or citation.');
    if (code === 'P0002') throw new NotFoundException('Evidence evaluation resource unavailable.');
    if (code === '40001' || code === '23505') throw new ConflictException('The rubric, evidence, evaluation or review changed.');
    this.logger.warn({ operation, code: /^[A-Z0-9]{5}$/.test(code) ? code : 'SHAPE' });
    throw new ServiceUnavailableException('Evidence evaluation unavailable.');
  }

  private async rpc<T>(
    context: WorkspaceReadContext, name: string, input: Record<string, unknown>, response: z.ZodType<T>,
  ): Promise<T> {
    const { data, error } = await workspaceReadClient(context).rpc(name, input);
    if (error) this.unavailable(name, error.code);
    const parsed = response.safeParse(data);
    if (!parsed.success) this.unavailable(name, 'SHAPE');
    return parsed.data;
  }

  async rubric(context: WorkspaceReadContext, jobId: number): Promise<JobEvidenceRubric | null> {
    const result = await this.rpc(context, 'job_evidence_rubric_v1', { p_job_id: jobId, p_criteria: null }, rubricResponse.nullable());
    if (result && result.jobId !== jobId) this.unavailable('job_evidence_rubric_v1', 'SHAPE');
    return result;
  }

  async saveRubric(context: WorkspaceReadContext, jobId: number, criteria: EvidenceCriterion[]): Promise<JobEvidenceRubric> {
    const result = await this.rpc(context, 'job_evidence_rubric_v1', { p_job_id: jobId, p_criteria: criteria }, rubricResponse);
    if (result.jobId !== jobId) this.unavailable('job_evidence_rubric_v1', 'SHAPE');
    return result;
  }

  async create(
    context: WorkspaceReadContext, jobId: number, candidateId: number, input: EvidenceEvaluationSubmission,
  ): Promise<EvidenceEvaluation> {
    const result = await this.rpc(context, 'record_evidence_evaluation_v1', {
      p_job_id: jobId, p_candidate_id: candidateId, p_rubric_id: input.rubricId,
      p_context: input.contextChunkIds, p_findings: input.findings,
    }, evaluationResponse);
    if (result.jobId !== jobId || result.candidateId !== candidateId || result.rubricId !== input.rubricId) {
      this.unavailable('record_evidence_evaluation_v1', 'SHAPE');
    }
    return result;
  }

  async latest(context: WorkspaceReadContext, jobId: number, candidateId: number): Promise<EvidenceEvaluation | null> {
    const result = await this.rpc(context, 'read_evidence_evaluation_v1',
      { p_evaluation_id: null, p_job_id: jobId, p_candidate_id: candidateId }, evaluationResponse.nullable());
    if (result && (result.jobId !== jobId || result.candidateId !== candidateId)) this.unavailable('read_evidence_evaluation_v1', 'SHAPE');
    return result;
  }

  async read(context: WorkspaceReadContext, id: string): Promise<EvidenceEvaluation> {
    const result = await this.rpc(context, 'read_evidence_evaluation_v1',
      { p_evaluation_id: id, p_job_id: null, p_candidate_id: null }, evaluationResponse);
    if (result.id !== id.toLowerCase()) this.unavailable('read_evidence_evaluation_v1', 'SHAPE');
    return result;
  }

  async review(context: WorkspaceReadContext, id: string, decision: EvidenceReviewDecision): Promise<EvidenceEvaluation> {
    const result = await this.rpc(context, 'review_evidence_evaluation_v1',
      { p_evaluation_id: id, p_decision: decision }, evaluationResponse);
    if (result.id !== id.toLowerCase() || result.state !== (decision === 'approve' ? 'approved' : 'request_changes')) {
      this.unavailable('review_evidence_evaluation_v1', 'SHAPE');
    }
    return result;
  }
}
