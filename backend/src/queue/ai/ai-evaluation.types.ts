export interface AiEvaluationJobData {
  workspaceId?: string;
  candidate_id?: number;
  full_name: string;
  college: string;
  cgpa: number;
  github: string;
  status: string;
  ai_score: number;
  force?: boolean;
  correlationId: string;
  enqueuedAt: number;
}

export interface AiEvaluationJobResult {
  evaluationVersion?: number;
  candidateId?: number;
  score: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  recommendation: string;
  interviewQuestions: string[];
  correlationId: string;
  processedAt: string;
  verdict?: import('@/lib/types').CommitteeVerdict;
  calibrated_score?: number;
  debate_transcript?: any[];
  claim_verification_matrix?: any[];
}

export interface JobStatusResponse {
  jobId: string;
  state: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'unknown';
  correlationId?: string;
  result?: AiEvaluationJobResult | any;
  error?: string;
  enqueuedAt?: number;
  finishedAt?: number;
}
