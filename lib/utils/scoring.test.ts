import { describe, it, expect } from 'vitest';
import { averageValidatedCandidateScore, validatedCandidateScore } from './scoring';
import { completedEvaluation } from '../../backend/test/fixtures/evaluation';
import { Candidate } from '@/lib/types';

function makeCandidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: 1,
    created_at: '',
    full_name: 'Test',
    email: 't@test.com',
    college: 'Test U',
    cgpa: 8,
    github: null,
    status: 'Pending',
    ai_score: 80,
    branch: null,
    best_ai_project: null,
    research_work: null,
    resume_url: null,
    resume_text: null,
    parsing_status: 'not_applicable',
    parsed_at: null,
    test_la: null,
    test_code: null,
    dataset_id: null,
    github_score: null,
    github_summary: null,
    github_languages: [],
    github_portfolio_verdict: null,
    github_highlights: [],
    github_strongest_repo: null,
    github_last_analyzed: null,
    ai_evaluation: null,
    ai_evaluated_at: null,
    ...overrides,
  };
}

describe('validated committee scores', () => {
  it('ignores historical AI, GitHub and imported test scores', () => {
    const historical = makeCandidate({ ai_score: 100, github_score: 99, test_la: 98, test_code: 97 });
    expect(validatedCandidateScore(historical)).toBeNull();
    expect(averageValidatedCandidateScore([historical])).toBeNull();
  });

  it('averages only validated evaluations and uses the evaluation score as authoritative', () => {
    const current = makeCandidate({ ai_score: 60, ai_evaluation: completedEvaluation() });
    const tampered = makeCandidate({ ai_evaluation: { ...completedEvaluation(), calibrated_score: 100 } });
    expect(validatedCandidateScore(current)).toBe(92);
    expect(averageValidatedCandidateScore([current, makeCandidate(), tampered])).toBe(92);
  });
});
