import React from 'react';

export interface VectorHireAppMeta {
  id: string;
  label: string;
  shortDesc: string;
  href: string;
  color: string;
  bgTint: string;
  badge: string;
  previewSteps: string[];
  previewMetric: string;
  codeSnippet: string;
}

export const VECTORHIRE_APPS: VectorHireAppMeta[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortDesc: 'Live pipeline KPIs, attention center, and recruiter daily scoreboard.',
    href: '/dashboard',
    color: '#3B5BDB',
    bgTint: 'rgba(59, 91, 219, 0.16)',
    badge: 'OS CORE',
    previewSteps: [
      'Sync workspace candidates, open JDs & scheduled interviews',
      'Flag candidates waiting on assessment or human review',
      'Surface priority scores & recent activity timeline',
    ],
    previewMetric: 'Live Scoreboard · 0ms stale reads',
    codeSnippet: 'GET /api/candidates + /api/interviews + /api/job-descriptions',
  },
  {
    id: 'candidates',
    label: 'Candidates',
    shortDesc: 'Living candidate directory, 8-stage Kanban board, CSV import & dossiers.',
    href: '/candidates',
    color: '#0891B2',
    bgTint: 'rgba(8, 145, 178, 0.16)',
    badge: 'ATS',
    previewSteps: [
      'Ingest candidate CSVs & structured profile metadata',
      'Filter by status, college, and validated rubric score',
      'Inspect complete candidate dossier & stage timeline',
    ],
    previewMetric: '8 Pipeline Stages · Audited Transitions',
    codeSnippet: 'PATCH /api/candidates/[id] -> ALLOWED_TRANSITIONS',
  },
  {
    id: 'job-descriptions',
    label: 'Jobs',
    shortDesc: 'Role requisitions, structured requirements & instant candidate matching.',
    href: '/job-descriptions',
    color: '#2563EB',
    bgTint: 'rgba(37, 99, 235, 0.14)',
    badge: 'ROLES',
    previewSteps: [
      'Define required stack, seniority & rubric weights',
      'Match candidates against role requirements with reasons',
      'Review skill-gap breakdown per applicant',
    ],
    previewMetric: 'Skill-Gap Matrix · Cited Matches',
    codeSnippet: 'POST /api/job-matches/run -> job_match_results',
  },
  {
    id: 'preview',
    label: 'Live Tour',
    shortDesc: 'Interactive zero-auth workspace tour with synthetic candidates & dossiers.',
    href: '/preview',
    color: '#7C3AED',
    bgTint: 'rgba(124, 58, 237, 0.14)',
    badge: 'SANDBOX',
    previewSteps: [
      'Explore pre-seeded candidates, jobs, and AI evaluations',
      'Inspect sample GitHub evidence and committee transcripts',
      'Preview full pipeline stages without signing in',
    ],
    previewMetric: 'Zero-Auth Tour · Instant Preview',
    codeSnippet: 'GET /preview -> lib/preview/preview-data.ts',
  },
  {
    id: 'ai-evaluation',
    label: 'AI Evaluation',
    shortDesc: 'Instant PDF resume matcher + 3-agent adversarial hiring committee SSE.',
    href: '/ai-evaluation',
    color: '#D97706',
    bgTint: 'rgba(217, 119, 6, 0.14)',
    badge: 'AGENTS',
    previewSteps: [
      'Upload PDF resume for structured skill extraction',
      'Stream Advocate -> Skeptic -> Hiring Manager debate',
      'Review claim verification matrix before human sign-off',
    ],
    previewMetric: '3 Debate Turns · Live SSE Brain',
    codeSnippet: 'GET /api/candidates/[id]/evaluate/stream',
  },
  {
    id: 'github-insights',
    label: 'GitHub',
    shortDesc: 'Bounded ReAct repository interrogation, PR history & test-to-source ratio.',
    href: '/github-insights',
    color: '#0F172A',
    bgTint: 'rgba(15, 23, 42, 0.14)',
    badge: 'CODE',
    previewSteps: [
      'Filter repository tree & prioritize core source modules',
      'Read bounded 150-line chunks without executing code',
      'Measure static test-to-source ratio & CI presence',
    ],
    previewMetric: '5-Turn ReAct · Zero Code Execution',
    codeSnippet: 'POST /api/ai/github -> repo-interrogator.ts',
  },
  {
    id: 'sourcing',
    label: 'Sourcing',
    shortDesc: 'Autonomous GitHub talent discovery with strict PENDING_HUMAN_APPROVAL.',
    href: '/sourcing',
    color: '#059669',
    bgTint: 'rgba(5, 150, 105, 0.14)',
    badge: 'HITL',
    previewSteps: [
      'Search matching GitHub builders by target stack',
      'Generate personalized outreach grounded in real repos',
      'Edit, approve, or reject before any email is sent',
    ],
    previewMetric: '100% Human Approval Gate',
    codeSnippet: 'POST /api/sourcing -> sourced_prospects',
  },
  {
    id: 'assessments',
    label: 'Assessments',
    shortDesc: 'Assessment queue dispatch, test score merging & eligibility tracking.',
    href: '/assessments',
    color: '#E11D48',
    bgTint: 'rgba(225, 29, 72, 0.14)',
    badge: 'TESTS',
    previewSteps: [
      'Identify Applied candidates ready for screening tests',
      'Dispatch tracked assessment invites via email queue',
      'Merge LA & Coding test CSV scores automatically',
    ],
    previewMetric: 'Auto-Eligibility · Timeline Logged',
    codeSnippet: 'POST /api/emails/send (type: assessment)',
  },
  {
    id: 'interview-scheduling',
    label: 'Interviews',
    shortDesc: 'Month calendar, Google Meet link generation & .ics invite delivery.',
    href: '/interview-scheduling',
    color: '#0284C7',
    bgTint: 'rgba(2, 132, 199, 0.14)',
    badge: 'MEET',
    previewSteps: [
      'Pick candidate & date on the interactive month grid',
      'Create Google Calendar event with Meet conference link',
      'Track Today, Upcoming & Completed interview sessions',
    ],
    previewMetric: 'Google Calendar + ICS Export',
    codeSnippet: 'POST /api/interviews -> calendar-service.ts',
  },
  {
    id: 'hiring-campaigns',
    label: 'Campaigns',
    shortDesc: 'Cohort & campus recruitment drives mapped to target institutions.',
    href: '/hiring-campaigns',
    color: '#EA580C',
    bgTint: 'rgba(234, 88, 12, 0.14)',
    badge: 'DRIVES',
    previewSteps: [
      'Organize campus & cohort hiring drives by institution',
      'Track applicant inflow linked to each drive',
      'Coordinate batch screening & interview slots',
    ],
    previewMetric: 'Cohort Tracking · Campus Funnel',
    codeSnippet: 'Campaigns Overview -> /hiring-campaigns',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortDesc: 'Hiring funnel conversion, AI score distribution & college yield charts.',
    href: '/analytics',
    color: '#4F46E5',
    bgTint: 'rgba(79, 70, 229, 0.14)',
    badge: 'KPI',
    previewSteps: [
      'Inspect stage-to-stage funnel conversion drop-off',
      'Visualize candidate score histogram across brackets',
      'Compare institution yield & average performance',
    ],
    previewMetric: 'Funnel · Distribution · Yield',
    codeSnippet: 'useAppData() -> Funnel + ScoreBuckets + Yield',
  },
  {
    id: 'settings',
    label: 'Settings',
    shortDesc: 'Workspace identity, AI provider chain, email & integration health.',
    href: '/settings',
    color: '#475569',
    bgTint: 'rgba(71, 85, 105, 0.14)',
    badge: 'ADMIN',
    previewSteps: [
      'Configure workspace profile & recruiter identity',
      'Inspect active Supabase, Redis, GitHub & SMTP status',
      'Switch Light / Dark OS appearance globally',
    ],
    previewMetric: 'Workspace · Health · Appearance',
    codeSnippet: 'useAuth() + ThemeModeContext',
  },
];
