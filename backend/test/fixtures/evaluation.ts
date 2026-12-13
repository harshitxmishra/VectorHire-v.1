import { I2_EVALUATION_VERSION } from '@/lib/ai/evaluation-integrity';

export function completedEvaluation(score = 92) {
  return {
    evaluationVersion: I2_EVALUATION_VERSION, score, calibrated_score: score,
    summary: 'Assessment from synthetic source evidence.',
    verdict: 'STRONG_HIRE' as const, strengths: ['Bounded worker'], weaknesses: ['Missing load test'],
    recommendation: 'Strong Hire', interviewQuestions: ['How is the worker bounded?'],
    claim_verification_matrix: [{ skill: 'Queue processing', status: 'VERIFIED_IN_CODE' as const, citation: 'worker.ts L1-10' }],
    debate_transcript: (['ADVOCATE', 'SKEPTIC', 'HIRING_MANAGER'] as const).map((agent) => ({
      agent, claim: 'Synthetic stage reasoning', evidence_citations: ['worker.ts L1-10'],
      timestamp: '2026-11-24T10:00:00Z',
    })),
  };
}
