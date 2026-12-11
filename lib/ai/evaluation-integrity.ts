import type { AIEvaluationResult, ClaimVerificationItem, CommitteeVerdict } from '@/lib/types';

export const I2_EVALUATION_VERSION = 2;

export function isCommitteeVerdict(value: unknown): value is CommitteeVerdict {
  return ['STRONG_HIRE', 'LEAN_HIRE', 'LEAN_NO_HIRE', 'NO_HIRE'].some((verdict) => verdict === value);
}

export function verdictMatchesScore(verdict: CommitteeVerdict, score: number): boolean {
  if (score >= 85) return verdict === 'STRONG_HIRE';
  if (score >= 70) return verdict === 'LEAN_HIRE';
  if (score >= 55) return verdict === 'LEAN_NO_HIRE';
  return verdict === 'NO_HIRE';
}

export function isClaimStatus(value: unknown): value is ClaimVerificationItem['status'] {
  return ['VERIFIED_IN_CODE', 'RESUME_ONLY', 'CONTRADICTED', 'MISSING'].some((status) => status === value);
}

export function isCurrentEvaluation(value: unknown): value is AIEvaluationResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as AIEvaluationResult;
  const nonempty = (item: unknown) => typeof item === 'string' && !!item.trim();
  const textList = (items: unknown) => Array.isArray(items) && items.every(nonempty);
  const stages = ['ADVOCATE', 'SKEPTIC', 'HIRING_MANAGER'];
  return result.evaluationVersion === I2_EVALUATION_VERSION
    && Number.isInteger(result.score) && result.score >= 0 && result.score <= 100
    && result.calibrated_score === result.score
    && (result.overall_score === undefined || result.overall_score === result.score)
    && isCommitteeVerdict(result.verdict) && verdictMatchesScore(result.verdict, result.score)
    && nonempty(result.summary) && nonempty(result.recommendation)
    && textList(result.strengths) && textList(result.weaknesses) && textList(result.interviewQuestions)
    && Array.isArray(result.debate_transcript) && result.debate_transcript.length === stages.length
    && result.debate_transcript.every((turn, index) => turn?.agent === stages[index]
      && nonempty(turn.claim) && textList(turn.evidence_citations) && turn.evidence_citations.length > 0)
    && Array.isArray(result.claim_verification_matrix) && result.claim_verification_matrix.length > 0
    && result.claim_verification_matrix.every((claim) =>
      claim && isClaimStatus(claim.status) && nonempty(claim.skill) && nonempty(claim.citation))
    && (!['STRONG_HIRE', 'LEAN_HIRE'].includes(result.verdict)
      || result.claim_verification_matrix.some((claim) => claim.status === 'VERIFIED_IN_CODE' || claim.status === 'RESUME_ONLY'));
}
