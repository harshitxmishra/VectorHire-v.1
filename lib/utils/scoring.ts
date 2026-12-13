import { isCurrentEvaluation } from '@/lib/ai/evaluation-integrity';
import type { Candidate } from '@/lib/types';

export function validatedCandidateScore(candidate: Candidate): number | null {
  return isCurrentEvaluation(candidate.ai_evaluation) ? candidate.ai_evaluation.score : null;
}

export function averageValidatedCandidateScore(candidates: Candidate[]): number | null {
  const scores = candidates.map(validatedCandidateScore).filter((score) => score !== null);
  return scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null;
}
