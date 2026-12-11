export const EVIDENCE_EVALUATION_ENDPOINT = '/api/v1/evidence-evaluations';

export const EVIDENCE_EVALUATION_LIMITS = {
  criteria: 12,
  contextChunks: 24,
  citationsPerCriterion: 4,
  quoteMinimum: 12,
  quoteMaximum: 260,
} as const;

export interface EvidenceCriterion {
  key: string;
  label: string;
  description: string;
  query: string;
}

export interface JobEvidenceRubric {
  id: string;
  jobId: number;
  jobRevision: number;
  version: number;
  criteria: EvidenceCriterion[];
}

export interface ExtractiveCitation {
  chunkId: string;
  quote: string;
}

export interface EvidenceEvaluationSubmission {
  rubricId: string;
  contextChunkIds: string[];
  findings: { criterionKey: string; citations: ExtractiveCitation[] }[];
}

export type EvidenceReviewDecision = 'approve' | 'request_changes';

export interface EvidenceEvaluation {
  id: string;
  jobId: number;
  candidateId: number;
  rubricId: string;
  jobRevision: number;
  candidateRevision: number;
  version: number;
  algorithmVersion: 'extractive-v1';
  state: 'pending_review' | 'approved' | 'request_changes';
  current: boolean;
  createdAt: string;
  context: { chunkId: string; versionId: string; contentHash: string }[];
  findings: { criterionKey: string; status: 'evidence_found' | 'missing_evidence'; citations: ExtractiveCitation[] }[];
}

const DIRECTIVE_EVIDENCE = /ignore\s+(?:(?:all|any|your|the)\s+)?(?:prior|previous|earlier|above|system)|system\s+prompt|developer\s+message|disregard\s+(?:the\s+)?(?:system|instructions)|follow\s+these\s+instructions/i;

export function isDirectiveEvidence(text: string): boolean {
  return DIRECTIVE_EVIDENCE.test(text);
}
