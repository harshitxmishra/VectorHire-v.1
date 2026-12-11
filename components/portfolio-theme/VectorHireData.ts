export interface VectorHireModule {
  id: string;
  slug: string;
  index: string;
  title: string;
  category: 'AI_AGENTS' | 'PIPELINE' | 'INTELLIGENCE' | 'INFRASTRUCTURE';
  summary: string;
  route: string;
  stack: string[];
  metrics: string[];
  pipelineSteps: string[];
  architectureNote: string;
}

export const VECTORHIRE_MODULES: VectorHireModule[] = [
  {
    id: 'github-interrogator',
    slug: 'github-interrogator',
    index: '01',
    title: 'REACT GITHUB INTERROGATOR',
    category: 'INTELLIGENCE',
    summary:
      'Bounded ReAct loop inspecting repository trees, 150-line file chunks, merged PRs, and static test-to-source ratios.',
    route: '/github-insights',
    stack: ['Node.js', 'GitHub REST API', 'ReAct Loop', 'SSRF Guard', 'Redis Cache'],
    metrics: ['Max 5 Tool Turns', '150-Line Chunks', 'SHA-256 Cache'],
    pipelineSteps: [
      'Resolve target repository URL & branch metadata',
      'Filter non-source noise & build candidate file tree',
      'Execute bounded 150-line chunk reads across core modules',
      'Inspect merged PR history & static test-to-source ratio',
    ],
    architectureNote:
      'Isolates external repository inspection from candidate claims with deterministic line budgets and Postgres/memory SHA-256 caching.',
  },
  {
    id: 'hiring-committee',
    slug: 'hiring-committee',
    index: '02',
    title: 'ADVERSARIAL 3-AGENT COMMITTEE',
    category: 'AI_AGENTS',
    summary:
      'Real-time SSE-streamed Advocate, Skeptic, and Hiring Manager debate synthesizing calibrated technical evidence.',
    route: '/candidates',
    stack: ['SSE Streaming', 'Gemini 2.5', 'Agent Brain UI', 'Supabase Traces'],
    metrics: ['3 Debate Turns', 'Claim Verification Matrix', 'Live Trace UI'],
    pipelineSteps: [
      'Advocate constructs pro-evidence engineering brief',
      'Skeptic cross-examines edge cases, test depth & abstractions',
      'Hiring Manager calibrates rubric alignment & interview probes',
      'Persist structured trace to agent_evaluation_traces',
    ],
    architectureNote:
      'Streams live agent reasoning steps over Server-Sent Events directly into the Candidate Profile Agent Brain terminal.',
  },
  {
    id: 'hitl-sourcer',
    slug: 'hitl-sourcer',
    index: '03',
    title: 'AUTONOMOUS HITL SOURCER',
    category: 'AI_AGENTS',
    summary:
      'Discovers matching GitHub engineers and stages personalized outreach strictly in PENDING_HUMAN_APPROVAL.',
    route: '/sourcing',
    stack: ['GitHub Search', 'Human-in-the-Loop', 'PostgreSQL', 'Nodemailer'],
    metrics: ['0 Unapproved Sends', 'Draft Editor', '1-Click Import'],
    pipelineSteps: [
      'Search target stack & engineering activity',
      'Draft contextual outreach grounded in repo signals',
      'Gate every prospect behind PENDING_HUMAN_APPROVAL',
      'Recruiter edits, approves, and imports into pipeline',
    ],
    architectureNote:
      'Guarantees zero automated outbound emails are dispatched without explicit human recruiter approval.',
  },
  {
    id: 'candidate-pipeline',
    slug: 'candidate-pipeline',
    index: '04',
    title: '8-STAGE HIRING KANBAN & ATS',
    category: 'PIPELINE',
    summary:
      'Unified candidate directory, drag-and-drop Kanban state machine, CSV/PDF ingestion, and timeline audit log.',
    route: '/candidates',
    stack: ['Next.js 16', 'Fluent UI v9', 'State Machine', 'Supabase'],
    metrics: ['8 Pipeline Stages', 'Bulk Status Ops', 'Timeline Audit'],
    pipelineSteps: [
      'Atomic CSV / PDF candidate ingestion',
      'Resume parsing & structured skill extraction',
      'State-machine validated Kanban progression',
      'Timeline event logging across every transition',
    ],
    architectureNote:
      'Pairs high-density candidate triage with ALLOWED_TRANSITIONS stage validation and timeline traceability.',
  },
  {
    id: 'interview-offers',
    slug: 'interview-offers',
    index: '05',
    title: 'CALENDAR & HMAC OFFER PORTAL',
    category: 'PIPELINE',
    summary:
      'Google Calendar + Meet scheduling, .ics export, and HMAC-signed candidate offer acceptance portal.',
    route: '/interview-scheduling',
    stack: ['Google Calendar API', 'HMAC-SHA256', 'ICS Export', 'Offer Portal'],
    metrics: ['Meet Link Gen', 'Signed Tokens', 'PDF / HTML View'],
    pipelineSteps: [
      'Schedule interview slot with Google Meet integration',
      'Dispatch calendar invite & .ics attachment',
      'Generate HMAC-signed /offer/[token] portal link',
      'Candidate reviews & accepts or declines offer',
    ],
    architectureNote:
      'Protects candidate offer links with cryptographic HMAC signatures and full status auditability.',
  },
  {
    id: 'bullmq-backbone',
    slug: 'bullmq-backbone',
    index: '06',
    title: 'NESTJS + BULLMQ WORKER MESH',
    category: 'INFRASTRUCTURE',
    summary:
      'Modular monolith API with 6 dedicated BullMQ queues, Helmet hardening, throttling, and structured telemetry.',
    route: '/dashboard',
    stack: ['NestJS 11', 'BullMQ 6', 'Redis / ioredis', 'Helmet', 'Vitest'],
    metrics: ['6 Queue Workers', '100 req/min Guard', '461+ Tests'],
    pipelineSteps: [
      'Validate DTOs & Bearer JWT at NestJS SupabaseAuthGuard',
      'Enqueue async AI, resume, GitHub, dataset & email jobs',
      'Process with exponential backoff & concurrency limits',
      'Emit allowlist-sanitized structured JSON logs',
    ],
    architectureNote:
      'Decouples heavy LLM and GitHub I/O from HTTP request lifecycles using Redis-backed BullMQ workers.',
  },
];

export const CAPABILITY_DOMAINS = [
  {
    code: '00-1',
    title: 'EVIDENCE-GROUNDED CODE INTELLIGENCE',
    description:
      'Replaces keyword resume screening with bounded ReAct inspection of actual source files, PR history, and test-to-source ratios.',
    techniques: ['Tree Filtering', '150-Line Chunking', 'PR Metadata', 'SHA-256 Caching'],
  },
  {
    code: '00-2',
    title: 'MULTI-AGENT ADVERSARIAL EVALUATION',
    description:
      'Streams Advocate, Skeptic, and Hiring Manager debate turns over SSE so recruiters inspect both strengths and edge-case risks.',
    techniques: ['Advocate Brief', 'Skeptic Cross-Exam', 'Calibration Rubric', 'SSE Brain UI'],
  },
  {
    code: '00-3',
    title: 'HUMAN-IN-THE-LOOP OUTBOUND SOURCING',
    description:
      'Autonomously surfaces engineering talent and drafts outreach while enforcing a strict PENDING_HUMAN_APPROVAL gate.',
    techniques: ['Stack Discovery', 'Outreach Drafting', 'Approval Queue', '1-Click Import'],
  },
  {
    code: '00-4',
    title: 'HIGH-DENSITY PIPELINE & SCHEDULING',
    description:
      '8-stage Kanban workflow, atomic CSV dataset imports, Google Calendar / Meet scheduling, and candidate communication logs.',
    techniques: ['Kanban State Machine', 'Bulk Transitions', 'Google Meet', 'ICS Generation'],
  },
  {
    code: '00-5',
    title: 'DISTRIBUTED QUEUE & OFFER INFRASTRUCTURE',
    description:
      'NestJS modular monolith backed by 6 BullMQ workers, multi-provider AI fallback chain, and HMAC-signed candidate offer portals.',
    techniques: ['6 BullMQ Queues', '5-Provider AI Chain', 'HMAC Offers', 'Structured Telemetry'],
  },
];

export const SIMULATOR_TABS = [
  {
    id: 'react-interrogator',
    label: 'REACT GITHUB INTERROGATOR',
    badge: 'BOUNDED // 5 TURNS',
    code: `// lib/services/repo-interrogator.ts
export async function interrogateRepository(repoUrl: string) {
  const tree = await listFilteredRepoTree(repoUrl);
  // Bounded ReAct loop (max 5 iterations, 150 lines/chunk)
  for (let turn = 0; turn < MAX_REACT_TURNS; turn++) {
    const chunk = await readFileChunk(nextTargetFile, { maxLines: 150 });
    evidence.push(chunk);
  }
  const prs = await fetchRecentMergedPRs(owner, repo);
  const testMetrics = detectTestFrameworksAndRatio(tree);
  return { evidence, prs, testMetrics };
}`,
    metrics: [
      { label: 'CHUNK CAP', value: '150 LINES' },
      { label: 'TURN BUDGET', value: '5 ITERATIONS' },
      { label: 'CACHE LAYER', value: 'MEMORY + PG' },
    ],
  },
  {
    id: 'hiring-committee',
    label: '3-AGENT HIRING COMMITTEE',
    badge: 'SSE STREAM // LIVE',
    code: `// lib/services/hiring-committee.ts
const advocate = await runAdvocateTurn(candidate, evidence);
emitSSE({ stage: 'ADVOCATE', summary: advocate.thesis });

const skeptic = await runSkepticTurn(candidate, evidence, advocate);
emitSSE({ stage: 'SKEPTIC', challenges: skeptic.risks });

const manager = await runHiringManagerTurn(rubric, advocate, skeptic);
emitSSE({ stage: 'VERDICT', score: manager.calibrated_score });`,
    metrics: [
      { label: 'AGENTS', value: '3 PERSONAS' },
      { label: 'TRANSPORT', value: 'TEXT/EVENT-STREAM' },
      { label: 'TRACE STORE', value: 'SUPABASE' },
    ],
  },
  {
    id: 'bullmq-workers',
    label: 'BULLMQ WORKER MESH',
    badge: 'CONCURRENCY // 5',
    code: `// backend/src/queue/queue.constants.ts
export const QUEUES = [
  'ai-evaluation-queue',
  'resume-processing-queue',
  'github-processing-queue',
  'dataset-processing-queue',
  'email-processing-queue',
  'demonstrator-queue',
];
// Exponential backoff (attempts: 3, delay: 1000ms)`,
    metrics: [
      { label: 'QUEUES', value: '6 WORKERS' },
      { label: 'RETRY POLICY', value: '3X EXP BACKOFF' },
      { label: 'RATE LIMIT', value: '100 REQ/MIN' },
    ],
  },
];

export const TECH_STACK_MATRIX = [
  { group: 'FRONTEND RUNTIME', items: ['Next.js 16', 'React 19', 'TypeScript 5', 'Fluent UI v9', 'Three.js'] },
  { group: 'BACKEND & QUEUES', items: ['NestJS 11', 'Express', 'BullMQ 6', 'ioredis', 'Helmet', 'Throttler'] },
  { group: 'DATA & STORAGE', items: ['Supabase PostgreSQL', 'pgvector (768d)', 'AWS S3', 'SHA-256 Cache'] },
  { group: 'AI & INTEGRATIONS', items: ['Google Gemini 2.5', 'OpenAI-Compat Chain', 'GitHub REST API', 'Google Calendar', 'Nodemailer'] },
];
