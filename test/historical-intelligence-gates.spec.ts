import { beforeEach, describe, expect, it, vi } from 'vitest';
import Papa from 'papaparse';
import { completedEvaluation } from '../backend/test/fixtures/evaluation';
import type { Candidate, SourcedProspect } from '@/lib/types';
import { projectCandidateIntelligence } from '@/lib/services/candidate-intelligence';
import { historicalProspect } from '@/lib/services/prospect-intelligence';
import { GET as exportCandidates } from '@/app/api/candidates/export/route';

const fixtures = vi.hoisted(() => ({ getCandidates: vi.fn(), verifyServerAuth: vi.fn() }));
vi.mock('@/lib/auth/server-auth', () => ({ verifyServerAuth: fixtures.verifyServerAuth }));
vi.mock('@/lib/services/candidate-service', () => ({ getCandidates: fixtures.getCandidates }));

const oldCandidate = Object.freeze({
  id: 1, full_name: '=historical profile', email: 'fixture@example.test', status: 'Hired',
  ai_score: 100, github_score: 98, github_summary: 'unverified repo evidence',
  ai_evaluation: { score: 100, verdict: 'STRONG_HIRE' },
} as Candidate);

describe('Historical intelligence export and record preservation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixtures.verifyServerAuth.mockResolvedValue({ authorized: true });
  });

  it('keeps historical scores and conclusions outside the export, while including validated results', async () => {
    const current = { ...oldCandidate, id: 2, full_name: 'Current fixture', ai_evaluation: completedEvaluation() };
    fixtures.getCandidates.mockResolvedValue([oldCandidate, current].map(projectCandidateIntelligence));
    const response = await exportCandidates(new Request('http://localhost/api/candidates/export'));
    const csv = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(csv).not.toMatch(/unverified repo evidence|STRONG_HIRE|github_score/);
    const rows = Papa.parse<Record<string, string>>(csv, { header: true }).data;
    expect(rows).toMatchObject([
      { validated_ai_score: '', intelligence_status: 'historical_unverified', full_name: "'=historical profile" },
      { validated_ai_score: '92', intelligence_status: 'validated' },
    ]);
    expect(oldCandidate.ai_score).toBe(100);
    expect(oldCandidate.status).toBe('Hired');
  });

  it('checks the session before loading records for export', async () => {
    fixtures.verifyServerAuth.mockResolvedValue({ authorized: false });
    const response = await exportCandidates(new Request('http://localhost/api/candidates/export'));
    expect(response.status).toBe(401);
    expect(fixtures.getCandidates).not.toHaveBeenCalled();
  });

  it('preserves a historical prospect record while withholding score, citations and draft', () => {
    const prospect = Object.freeze({
      id: 7, status: 'APPROVED', score: 99, cited_repos: ['unverified'],
      personalized_email_draft: 'Historical draft',
    } as SourcedProspect);
    expect(historicalProspect(prospect)).toMatchObject({
      id: 7, status: 'APPROVED', intelligence_status: 'historical_unverified', score: null,
      cited_repos: [], personalized_email_draft: '',
    });
    expect(prospect.personalized_email_draft).toBe('Historical draft');
    expect(prospect.score).toBe(99);
  });
});
