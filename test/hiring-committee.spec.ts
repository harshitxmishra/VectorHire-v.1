import { describe, it, expect, vi, beforeEach } from 'vitest';
import { aiGenerateJSON } from '@/lib/ai/client';
import { POST as evaluate } from '@/app/api/ai/evaluate/route';
import { GET as streamEvaluation } from '@/app/api/candidates/[id]/evaluate/stream/route';
import { runHiringCommittee } from '@/lib/services/hiring-committee';
import { computeContentHash } from '@/lib/services/cache-service';
import { DebateTurn, CommitteeVerdict } from '@/lib/types';

// These requests exercise provider failure after the workspace boundary has granted access.
vi.mock('@/lib/auth/server-auth', () => ({
  verifyServerAuth: vi.fn().mockResolvedValue({ authorized: true }),
}));

vi.mock('@/lib/services/repo-interrogator', () => ({ runRepoInterrogation: vi.fn(async () => ({
  collectionStatus: 'complete',
  inspected_files: [{ repo: 'fixture', path: 'src/worker.ts', lines: 'L1-10', architectural_notes: 'Bounded fixture worker', code_quality_score: 80 }],
  line_specific_interview_questions: [{ repo: 'fixture', path: 'src/worker.ts', line_range: 'L1-10', question: 'How is the fixture bounded?' }],
  tool_traces: [],
})) }));
vi.mock('@/lib/ai/client', () => ({ aiGenerateJSON: vi.fn() }));
const db = vi.hoisted(() => ({ update: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ supabase: { from: () => ({
  update: db.update,
  upsert: db.upsert,
  select: (columns: string) => ({ eq: () => ({ single: async () => columns === '*'
    ? { data: { id: 902, full_name: 'Fixture candidate', resume_text: 'Built and maintained a typed queue worker.' } }
    : { error: 'fixture cache miss' }
  }) }),
}) } }));
vi.mock('@/lib/services/timeline-service', () => ({ logTimelineEvent: vi.fn() }));

const turn = { claim: 'The fixture describes bounded asynchronous background workers.', evidence_citations: ['fixture/src/worker.ts L1-10'] };
const synthesis = {
  verdict: 'LEAN_HIRE', calibrated_score: 75, summary: 'Role match based on the supplied implementation.',
  strengths: ['Bounded workers'], weaknesses: ['Failure recovery needs review'],
  synthesis_claim: 'The fixture demonstrates bounded workers with gaps around recovery.',
  claim_verification_matrix: [{ skill: 'Queue handling', status: 'VERIFIED_IN_CODE', citation: 'fixture/src/worker.ts L1-10' }],
};
beforeEach(() => {
  db.update.mockReset().mockReturnValue({ eq: async () => ({}) });
  db.upsert.mockReset().mockResolvedValue({});
  vi.mocked(aiGenerateJSON).mockReset().mockImplementation(async ({ prompt }) =>
    (prompt.includes('SYNTHESIZER') ? synthesis : turn) as never);
});

describe('Phase 2: Adversarial 3-Agent Hiring Committee Debate Pattern', () => {
  const sampleCandidateInput = {
    candidate_id: 902,
    full_name: 'Elena Rostova',
    college: 'Carnegie Mellon',
    cgpa: 3.9,
    github: 'https://github.com/elena-rostova/distributed-raft',
    resume_text: 'Led development of distributed Raft consensus library in TypeScript. Built resilient Redis BullMQ workers with exponential backoff.',
    best_ai_project: 'Autonomous Log Anomaly Classifier with vector embeddings',
    job_description: {
      title: 'Staff Backend Engineer (Distributed Systems)',
      requirements: 'Deep experience in TypeScript, Redis, distributed consensus algorithms, and test-driven development.',
    },
    force: true,
  };

  it.each([[0, 'Advocate'], [1, 'Skeptic'], [2, 'Synthesis']] as const)(
    'abstains when stage %i (%s) fails', async (stage, name) => {
      for (let i = 0; i < stage; i++) vi.mocked(aiGenerateJSON).mockResolvedValueOnce(turn);
      vi.mocked(aiGenerateJSON).mockRejectedValueOnce(new Error('Fixture provider unavailable'));
      const onTurn = vi.fn();
      await expect(runHiringCommittee({ ...sampleCandidateInput, onTurn })).rejects.toThrow(name);
      expect(onTurn).toHaveBeenCalledTimes(stage);
      expect(db.update).not.toHaveBeenCalled();
      expect(db.upsert).not.toHaveBeenCalled();
    }
  );

  it('rejects a malformed favorable synthesis without writing any assessment', async () => {
    vi.mocked(aiGenerateJSON).mockResolvedValueOnce(turn).mockResolvedValueOnce(turn)
      .mockResolvedValueOnce({ ...synthesis, verdict: 'STRONG_HIRE', calibrated_score: 500 });
    await expect(runHiringCommittee(sampleCandidateInput)).rejects.toThrow('Synthesis');
    expect(db.update).not.toHaveBeenCalled();
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('abstains before invoking any provider when candidate evidence is missing', async () => {
    await expect(runHiringCommittee({ full_name: 'Fixture', resume_text: 'Unavailable' }))
      .rejects.toThrow('Insufficient evidence');
    expect(aiGenerateJSON).not.toHaveBeenCalled();
  });

  it('returns synchronous failure without a verdict or assessment write', async () => {
    vi.mocked(aiGenerateJSON).mockRejectedValueOnce(new Error('Fixture unavailable'));
    const res = await evaluate(new Request('http://localhost/api/ai/evaluate', {
      method: 'POST', body: JSON.stringify({ candidate_id: 902, full_name: 'Fixture', force: true }),
    }));
    expect(res.status).toBe(502);
    expect(await res.json()).not.toHaveProperty('verdict');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('streams preliminary turns followed by an error without a completed event', async () => {
    vi.mocked(aiGenerateJSON).mockResolvedValueOnce(turn).mockResolvedValueOnce(turn)
      .mockRejectedValueOnce(new Error('Fixture synthesis unavailable'));
    const res = await streamEvaluation(new Request('http://localhost/api/candidates/902/evaluate/stream?force=true'), {
      params: Promise.resolve({ id: '902' }),
    });
    const events = await res.text();
    expect(events.match(/event: agent_turn/g)).toHaveLength(2);
    expect(events).toContain('event: error');
    expect(events).not.toContain('evaluation_complete');
    expect(events).not.toContain('LEAN_HIRE');
    expect(db.update).not.toHaveBeenCalled();
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('does not cache a result when candidate persistence fails', async () => {
    db.update.mockReturnValueOnce({ eq: async () => ({ error: { message: 'fixture write error' } }) });
    await expect(runHiringCommittee(sampleCandidateInput)).rejects.toThrow('could not be saved');
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('orchestrates 3 distinct debate turns: ADVOCATE, SKEPTIC, and HIRING_MANAGER', async () => {
    const recordedTurns: DebateTurn[] = [];
    const result = await runHiringCommittee({
      ...sampleCandidateInput,
      onTurn: (turn) => recordedTurns.push(turn),
    });

    expect(result).toBeDefined();
    expect(result.debate_transcript.length).toBeGreaterThanOrEqual(3);

    const agentsInTranscript = result.debate_transcript.map((t) => t.agent);
    expect(agentsInTranscript).toContain('ADVOCATE');
    expect(agentsInTranscript).toContain('SKEPTIC');
    expect(agentsInTranscript).toContain('HIRING_MANAGER');
  });

  it('Advocate agent builds strong pro-hire case highlighting engineering depth and code evidence', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);
    const advocateTurn = result.debate_transcript.find((t) => t.agent === 'ADVOCATE');

    expect(advocateTurn).toBeDefined();
    expect(advocateTurn?.claim.length).toBeGreaterThan(20);
    expect(advocateTurn?.evidence_citations.length).toBeGreaterThan(0);
    expect(advocateTurn?.timestamp).toBeDefined();
  });

  it('Skeptic agent cross-examines claims and inspects edge cases, tests, or shallow abstractions', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);
    const skepticTurn = result.debate_transcript.find((t) => t.agent === 'SKEPTIC');

    expect(skepticTurn).toBeDefined();
    expect(skepticTurn?.claim.length).toBeGreaterThan(20);
    expect(skepticTurn?.evidence_citations.length).toBeGreaterThan(0);
  });

  it('Hiring Manager synthesizes opposing views against the JD rubric into a calibrated verdict', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);
    const validVerdicts: CommitteeVerdict[] = ['STRONG_HIRE', 'LEAN_HIRE', 'LEAN_NO_HIRE', 'NO_HIRE'];

    expect(validVerdicts).toContain(result.verdict);
    expect(typeof result.calibrated_score).toBe('number');
    expect(result.calibrated_score).toBeGreaterThanOrEqual(0);
    expect(result.calibrated_score).toBeLessThanOrEqual(100);
  });

  it('verdict accurately aligns with the calibrated score boundary thresholds', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);

    if (result.calibrated_score >= 85) {
      expect(result.verdict).toBe('STRONG_HIRE');
    } else if (result.calibrated_score >= 70) {
      expect(result.verdict).toBe('LEAN_HIRE');
    } else if (result.calibrated_score >= 55) {
      expect(result.verdict).toBe('LEAN_NO_HIRE');
    } else {
      expect(result.verdict).toBe('NO_HIRE');
    }
  });

  it('constructs a claim verification matrix categorizing skills with verifiable citations', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);

    expect(result.claim_verification_matrix).toBeDefined();
    expect(result.claim_verification_matrix.length).toBeGreaterThan(0);

    const validStatuses = ['VERIFIED_IN_CODE', 'RESUME_ONLY', 'CONTRADICTED', 'MISSING'];
    for (const item of result.claim_verification_matrix) {
      expect(item.skill).toBeDefined();
      expect(validStatuses).toContain(item.status);
      expect(item.citation).toBeDefined();
    }
  });

  it('includes inspected code files and line-specific questions in the committee result', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);

    expect(result.inspected_files).toBeDefined();
    expect(result.inspected_files.length).toBeGreaterThanOrEqual(1);
    expect(result.line_specific_interview_questions).toBeDefined();
    expect(result.line_specific_interview_questions.length).toBeGreaterThanOrEqual(1);
  });

  it('computes stable SHA-256 content hashes for reproducible caching', () => {
    const hashA = computeContentHash({
      candidateId: 902,
      github: 'https://github.com/elena-rostova/distributed-raft',
      skills: ['TypeScript', 'Redis'],
    });
    const hashB = computeContentHash({
      candidateId: 902,
      github: 'https://github.com/elena-rostova/distributed-raft',
      skills: ['TypeScript', 'Redis'],
    });
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns cached debate and evaluation result instantly when force is false', async () => {
    // First run with force=true populates cache
    const initial = await runHiringCommittee(sampleCandidateInput);
    expect(initial).toBeDefined();

    // Second run without force should return cached result rapidly
    const cached = await runHiringCommittee({
      ...sampleCandidateInput,
      force: false,
    });
    expect(cached).toBeDefined();
    expect(cached.verdict).toBe(initial.verdict);
    expect(cached.calibrated_score).toBe(initial.calibrated_score);
  });

  it('surfaces high-level summary and recommendation matching the committee outcome', async () => {
    const result = await runHiringCommittee(sampleCandidateInput);

    expect(result.summary).toBeDefined();
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ ai_score: 75 }));
    expect(db.update.mock.calls[0][0]).not.toHaveProperty('status');
    expect(result.recommendation).toBeDefined();
    expect(result.strengths.length).toBeGreaterThan(0);
  });
});
