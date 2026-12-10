export const CANDIDATE_READ_ENDPOINT = '/api/v1/candidate-directory';
export const CANDIDATE_SORTS = ['created_at', 'full_name', 'test_code', 'ai_score', 'id'] as const;

export interface CandidateSummary {
  id: number;
  full_name: string;
  email: string;
  college: string | null;
  branch: string | null;
  status: string;
  test_code: number | null;
  test_la: number | null;
  ai_score: number | null;
  created_at: string;
}

export interface CandidateDetail extends CandidateSummary {
  cgpa: number | null;
  github: string | null;
  parsing_status: string | null;
}

export interface CandidateReadPage {
  candidates: CandidateSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
