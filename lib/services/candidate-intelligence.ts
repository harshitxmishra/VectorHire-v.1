import { isCurrentEvaluation } from '@/lib/ai/evaluation-integrity';
import type { Candidate } from '@/lib/types';

export function projectCandidateIntelligence(candidate: Candidate): Candidate {
  const evaluation = isCurrentEvaluation(candidate.ai_evaluation) ? candidate.ai_evaluation : null;
  const historicalAI = candidate.ai_evaluation != null || (candidate.ai_score != null && candidate.ai_score !== 0)
    || !!candidate.ai_evaluated_at;
  const historicalGitHub = candidate.github_score != null || !!candidate.github_summary
    || !!candidate.github_last_analyzed;

  return {
    ...candidate,
    ai_score: evaluation?.score ?? null,
    ai_evaluation: evaluation,
    ai_evaluated_at: evaluation ? candidate.ai_evaluated_at : null,
    intelligence_status: evaluation ? 'validated' : historicalAI ? 'historical_unverified' : 'unavailable',
    github_intelligence_status: historicalGitHub ? 'historical_unverified' : 'unavailable',
    github_score: null,
    github_summary: null,
    github_languages: [],
    github_highlights: [],
    github_portfolio_verdict: null,
    github_strongest_repo: null,
    github_last_analyzed: null,
  };
}
