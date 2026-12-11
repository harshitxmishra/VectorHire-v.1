export const RECRUITMENT_READS = '/api/v1/recruitment-reads';

export interface ReadPage<T> {
  rows: T[];
  total: number;
  page: number;
  limit: number;
}

export interface JobSummary {
  id: number;
  title: string;
  created_at: string;
}

export interface JobDetail extends JobSummary {
  requirements: string;
  matchAvailability: 'versioned_results_required';
}

export interface InterviewSummary {
  id: number;
  candidate_id: number;
  scheduled_date: string;
  duration_minutes: number;
  status: string;
}

export interface TimelineSummary {
  id: number;
  candidate_id: number;
  created_at: string;
  event_type: string;
}

export interface RecruitmentOverview {
  candidates: {
    total: number;
    hired: number;
    shortlisted: number;
    pending: number;
    interview_stage: number;
    assessment_stage: number;
    assessment_completed_stage: number;
    offer_stage: number;
    validated: number;
    average_score: number | null;
    average_cgpa: number | null;
    score_at_least_70: number;
    score_at_least_80: number;
    score_90: number;
    score_80: number;
    score_70: number;
    score_below_70: number;
  };
  interviews: { total: number; upcoming: number; next_seven_days: number };
  jobs: number;
  colleges: { college: string; total: number; shortlisted: number }[];
}
