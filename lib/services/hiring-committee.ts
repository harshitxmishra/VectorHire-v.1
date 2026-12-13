import { hasEvidenceText, matchesAISchema } from '@/lib/ai/validation';
import { isCurrentEvaluation, I2_EVALUATION_VERSION, isCommitteeVerdict, isClaimStatus, verdictMatchesScore } from '@/lib/ai/evaluation-integrity';
import { aiGenerateJSON } from '@/lib/ai/client';
import { AISchema } from '@/lib/ai/types';
import { supabase } from '@/lib/supabase/client';
import {
  computeContentHash,
  getCachedAIEvaluation,
  setCachedAIEvaluation,
} from '@/lib/services/cache-service';
import {
  runRepoInterrogation,
  RepoInterrogationResult,
} from '@/lib/services/repo-interrogator';
import {
  AIEvaluationResult,
  ClaimVerificationItem,
  CommitteeVerdict,
  DebateTurn,
  InspectedFile,
  LineSpecificQuestion,
  ToolExecutionTrace,
} from '@/lib/types';
import { logTimelineEvent } from '@/lib/services/timeline-service';

export interface HiringCommitteeInput {
  candidate_id?: number;
  full_name: string;
  college?: string;
  cgpa?: number;
  github?: string | null;
  status?: string;
  resume_text?: string | null;
  best_ai_project?: string | null;
  research_work?: string | null;
  job_description_id?: number | null;
  job_description?: {
    title: string;
    requirements: string;
  } | null;
  force?: boolean;
  onTurn?: (turn: DebateTurn) => void;
  onTrace?: (trace: ToolExecutionTrace) => void;
}

export interface HiringCommitteeResult extends AIEvaluationResult {
  evaluationVersion: typeof I2_EVALUATION_VERSION;
  verdict: CommitteeVerdict;
  calibrated_score: number;
  debate_transcript: DebateTurn[];
  claim_verification_matrix: ClaimVerificationItem[];
  inspected_files: InspectedFile[];
  line_specific_interview_questions: LineSpecificQuestion[];
  tool_traces: ToolExecutionTrace[];
}

const advocateSchema: AISchema = {
  type: 'object',
  properties: {
    claim: { type: 'string' },
    evidence_citations: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['claim', 'evidence_citations'],
};

const skepticSchema: AISchema = {
  type: 'object',
  properties: {
    claim: { type: 'string' },
    evidence_citations: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['claim', 'evidence_citations'],
};

const hiringManagerSchema: AISchema = {
  type: 'object',
  properties: {
    verdict: { type: 'string' },
    calibrated_score: { type: 'number', minimum: 0, maximum: 100 },
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    weaknesses: { type: 'array', items: { type: 'string' } },
    claim_verification_matrix: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          skill: { type: 'string' },
          status: { type: 'string' },
          citation: { type: 'string' },
        },
        required: ['skill', 'status', 'citation'],
      },
    },
    synthesis_claim: { type: 'string' },
  },
  required: [
    'verdict',
    'calibrated_score',
    'summary',
    'strengths',
    'weaknesses',
    'claim_verification_matrix',
    'synthesis_claim',
  ],
};

/**
 * Executes the 3-Agent Adversarial Debate Hiring Committee:
 * Agent 1: Advocate (Argues for hiring based on code depth and steep learning curves)
 * Agent 2: Skeptic (Principal Engineer cross-examining resume claims against code/commits)
 * Agent 3: Hiring Manager (Synthesizes arguments against JD rubric to produce final verdict)
 */
export async function runHiringCommittee(
  input: HiringCommitteeInput
): Promise<HiringCommitteeResult> {
  const {
    candidate_id,
    full_name,
    college = 'Unknown',
    cgpa = 0,
    github,
    status = 'Applied',
    resume_text,
    best_ai_project,
    research_work,
    job_description,
    force = false,
    onTurn,
    onTrace,
  } = input;

  const contentHash = computeContentHash({
    evaluationVersion: I2_EVALUATION_VERSION,
    candidate_id,
    full_name,
    college,
    cgpa,
    github,
    status,
    job_description,
    job_description_id: input.job_description_id,
    resume_text,
    best_ai_project,
    research_work,
  });

  // Fast cache check
  if (!force) {
    const cached = await getCachedAIEvaluation(contentHash, isCurrentEvaluation);
    if (isCurrentEvaluation(cached)) {
      return cached as HiringCommitteeResult;
    }
  }

  // Phase 1 ReAct Repo Interrogation
  let interrogation: RepoInterrogationResult;
  if (github) {
    interrogation = await runRepoInterrogation({
      candidateId: candidate_id,
      githubUrl: github,
      force,
      onTrace,
    });
    if (interrogation.collectionStatus !== 'complete') {
      throw new Error('GitHub evidence is unavailable or incomplete. Committee evaluation was not generated.');
    }
  } else {
    interrogation = {
      inspected_files: [],
      line_specific_interview_questions: [],
      tool_traces: [],
    };
  }

  if (!interrogation.inspected_files.length && ![resume_text, best_ai_project, research_work].some(hasEvidenceText)) {
    throw new Error('Insufficient evidence to evaluate this candidate.');
  }

  const debateTranscript: DebateTurn[] = [];

  const recordTurn = (turn: DebateTurn) => {
    debateTranscript.push(turn);
    if (onTurn) onTurn(turn);
  };

  const targetRole = job_description?.title || 'Senior Software Engineer (Fullstack / Backend)';
  const targetReqs =
    job_description?.requirements ||
    'Strong systems programming in TypeScript/Node.js, PostgreSQL relational design, distributed background workers (Redis/BullMQ), API reliability, testing discipline (Vitest/Jest), and CI/CD pipelines.';

  const codeContext = interrogation.inspected_files
    .map(
      (f) =>
        `- File: ${f.repo}/${f.path} (${f.lines})\n  Notes: ${f.architectural_notes}\n  Code Quality Score: ${f.code_quality_score}/100`
    )
    .join('\n');

  const questionsContext = interrogation.line_specific_interview_questions
    .map((q) => `- ${q.question} (${q.path} ${q.line_range})`)
    .join('\n');

  // Turn 1: Advocate Agent
  let advocateClaim = '';
  let advocateCitations: string[] = [];

  try {
    const advResult = await aiGenerateJSON<{
      claim: string;
      evidence_citations: string[];
    }>({
      prompt: `You are the ADVOCATE AGENT on an engineering hiring committee.
Candidate: ${full_name} (${college}, CGPA: ${cgpa})
Target Role: ${targetRole}
Target Requirements: ${targetReqs}

Verified Code Evidence:
${codeContext || 'No public repository code found; relying on project claims.'}

Resume / Project Details:
${resume_text ? resume_text.slice(0, 1500) : 'Resume unavailable'}
${best_ai_project ? `Best Project: ${best_ai_project}` : ''}
${research_work ? `Research: ${research_work}` : ''}

Your Mandate:
Argue vigorously FOR hiring the candidate. Highlight engineering depth, architectural maturity, steep learning curves, concurrency handling, and concrete code evidence from inspected files. Emphasize why this candidate will exceed expectations in the target role.`,
      schema: advocateSchema,
    }, (result) => Array.isArray(result?.evidence_citations) && result.evidence_citations.length > 0);
    if (!matchesAISchema(advResult, advocateSchema) || !advResult.evidence_citations.length) {
      throw new Error('Invalid advocate reasoning.');
    }

    advocateClaim = advResult.claim;
    advocateCitations = advResult.evidence_citations;
  } catch {
    throw new Error('Advocate evaluation unavailable. No final assessment was issued.');
  }

  recordTurn({
    agent: 'ADVOCATE',
    claim: advocateClaim,
    evidence_citations: advocateCitations,
    timestamp: new Date().toISOString(),
  });

  // Turn 2: Skeptic (Principal Engineer) Agent
  let skepticClaim = '';
  let skepticCitations: string[] = [];

  try {
    const skepResult = await aiGenerateJSON<{
      claim: string;
      evidence_citations: string[];
    }>({
      prompt: `You are the SKEPTIC AGENT (Principal Staff Systems Engineer) on an engineering hiring committee.
Candidate: ${full_name}
Target Role: ${targetRole}
Target Requirements: ${targetReqs}

Advocate's Argument:
"${advocateClaim}"

Verified Code Evidence:
${codeContext}

Probed Questions / Vulnerabilities:
${questionsContext}

Resume Claims:
${resume_text ? resume_text.slice(0, 1500) : 'Resume unavailable'}

Your Mandate:
Cross-examine the candidate critically. Argue AGAINST hiring or challenge every resume claim against actual codebase evidence.
Identify supported weaknesses and gaps. Do not invent defects or treat unavailable evidence as proof of a defect.`,
      schema: skepticSchema,
    }, (result) => Array.isArray(result?.evidence_citations) && result.evidence_citations.length > 0);
    if (!matchesAISchema(skepResult, skepticSchema) || !skepResult.evidence_citations.length) {
      throw new Error('Invalid skeptic reasoning.');
    }

    skepticClaim = skepResult.claim;
    skepticCitations = skepResult.evidence_citations;
  } catch {
    throw new Error('Skeptic evaluation unavailable. No final assessment was issued.');
  }

  recordTurn({
    agent: 'SKEPTIC',
    claim: skepticClaim,
    evidence_citations: skepticCitations,
    timestamp: new Date().toISOString(),
  });

  // Turn 3: Hiring Manager (Synthesizer) Agent
  let verdict: CommitteeVerdict;
  let calibratedScore: number;
  let summary = '';
  let strengths: string[] = [];
  let weaknesses: string[] = [];
  let claimMatrix: ClaimVerificationItem[] = [];
  let synthesisClaim = '';

  const validSynthesis = (result: unknown): boolean => {
    if (!matchesAISchema(result, hiringManagerSchema)) return false;
    const value = result as { verdict: string; calibrated_score: number; claim_verification_matrix: ClaimVerificationItem[] };
    return isCommitteeVerdict(value.verdict) && Number.isInteger(value.calibrated_score)
      && verdictMatchesScore(value.verdict, value.calibrated_score)
      && value.claim_verification_matrix.length > 0
      && value.claim_verification_matrix.every(({ status }) =>
        isClaimStatus(status) && (status !== 'VERIFIED_IN_CODE' || interrogation.inspected_files.length > 0))
      && (!['STRONG_HIRE', 'LEAN_HIRE'].includes(value.verdict)
        || value.claim_verification_matrix.some(({ status }) => status === 'VERIFIED_IN_CODE' || status === 'RESUME_ONLY'));
  };

  try {
    const hmResult = await aiGenerateJSON<{
      verdict: string;
      calibrated_score: number;
      summary: string;
      strengths: string[];
      weaknesses: string[];
      claim_verification_matrix: ClaimVerificationItem[];
      synthesis_claim: string;
    }>({
      prompt: `You are the HIRING MANAGER & SYNTHESIZER on the engineering hiring committee.
Candidate: ${full_name}
Target Role: ${targetRole}
Job Description Requirements: ${targetReqs}

Debate Arguments:
Advocate: "${advocateClaim}"
Citations: ${advocateCitations.join('; ')}

Skeptic: "${skepticClaim}"
Citations: ${skepticCitations.join('; ')}

Inspected Code & Questions:
${codeContext}
${questionsContext}

Your Mandate:
1. Synthesize both arguments strictly against the target Job Description rubric.
2. Resolve contradictions between Advocate and Skeptic.
3. Emit a final calibrated verdict: one of "STRONG_HIRE" | "LEAN_HIRE" | "LEAN_NO_HIRE" | "NO_HIRE".
4. Emit calibrated_score (0-100 integer). Use STRONG_HIRE for 85–100, LEAN_HIRE for 70–84, LEAN_NO_HIRE for 55–69, and NO_HIRE for 0–54.
5. Build a claim_verification_matrix verifying key JD skills as "VERIFIED_IN_CODE" | "RESUME_ONLY" | "CONTRADICTED" | "MISSING".
6. Provide concise executive summary, top 3 strengths, and top 2-3 weaknesses.`,
      schema: hiringManagerSchema,
    }, validSynthesis);
    if (!validSynthesis(hmResult) || !isCommitteeVerdict(hmResult.verdict)) {
      throw new Error('Invalid synthesis reasoning.');
    }
    verdict = hmResult.verdict;
    calibratedScore = hmResult.calibrated_score;
    summary = hmResult.summary;
    strengths = hmResult.strengths;
    weaknesses = hmResult.weaknesses;
    claimMatrix = hmResult.claim_verification_matrix;
    synthesisClaim = hmResult.synthesis_claim;
  } catch {
    throw new Error('Synthesis unavailable. No final assessment was issued.');
  }

  recordTurn({
    agent: 'HIRING_MANAGER',
    claim: synthesisClaim || summary,
    evidence_citations: [
      `Final Committee Verdict: ${verdict} (${calibratedScore}/100)`,
      `Matched against JD: ${targetRole}`,
    ],
    timestamp: new Date().toISOString(),
  });

  const interviewQuestions = interrogation.line_specific_interview_questions.map(
    (q) => q.question
  );

  const finalResult: HiringCommitteeResult = {
    evaluationVersion: I2_EVALUATION_VERSION,
    score: calibratedScore,
    overall_score: calibratedScore,
    calibrated_score: calibratedScore,
    verdict,
    summary,
    strengths,
    weaknesses,
    recommendation:
      verdict === 'STRONG_HIRE'
        ? 'Strong Hire'
        : verdict === 'LEAN_HIRE'
        ? 'Hire'
        : verdict === 'LEAN_NO_HIRE'
        ? 'Lean No Hire'
        : 'Do Not Hire',
    interviewQuestions,
    recommended_interview_questions: interviewQuestions,
    debate_transcript: debateTranscript,
    claim_verification_matrix: claimMatrix,
    inspected_files: interrogation.inspected_files,
    line_specific_interview_questions: interrogation.line_specific_interview_questions,
    tool_traces: interrogation.tool_traces,
    jd_skill_matrix: claimMatrix.map((c) => ({
      skill: c.skill,
      status:
        c.status === 'VERIFIED_IN_CODE'
          ? 'verified_via_github'
          : c.status === 'RESUME_ONLY'
          ? 'resume_only'
          : 'missing',
      evidence: c.citation,
    })),
    standout_evidence: interrogation.inspected_files.map((f) => ({
      claim: f.architectural_notes,
      citation: `${f.repo}/${f.path}`,
      repo: f.repo,
      commitOrReadme: f.lines,
    })),
  };

  if (!isCurrentEvaluation(finalResult)) throw new Error('Evaluation incomplete.');

  if (candidate_id) {
    const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
    const workspaceId = await getVerifiedWorkspaceId();
    let updateQuery = supabase
      .from('candidates')
      .update({
        ai_score: calibratedScore,
        ai_evaluation: finalResult,
        ai_evaluated_at: new Date().toISOString(),
      })
      .eq('id', candidate_id);
    if (workspaceId) updateQuery = updateQuery.eq('workspace_id', workspaceId);
    const { error } = await updateQuery;
    if (error) throw new Error('The completed evaluation could not be saved.');

    try {
      await logTimelineEvent(candidate_id, 'ai_evaluated', `Committee Verdict: ${verdict} (${calibratedScore}/100)`);
      await supabase
        .from('agent_evaluation_traces')
        .insert({
          candidate_id,
          verdict,
          calibrated_score: calibratedScore,
          debate_transcript: debateTranscript,
          claim_verification_matrix: claimMatrix,
          inspected_files: interrogation.inspected_files,
          line_specific_interview_questions: interrogation.line_specific_interview_questions,
          tool_traces: interrogation.tool_traces,
          content_hash: contentHash,
          ...(workspaceId ? { workspace_id: workspaceId } : {}),
        });
    } catch {
      // Optional timeline and trace writes do not invalidate the saved evaluation.
    }
  }

  await setCachedAIEvaluation(
    contentHash,
    candidate_id ?? null,
    input.job_description_id ?? null,
    finalResult,
  );

  return finalResult;
}
