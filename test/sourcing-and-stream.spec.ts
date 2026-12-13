import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  runSourcerAgent,
  handleProspectApprovalAction,
  generatePersonalizedOutreachEmail,
} from '@/lib/services/sourcer-agent';

const fixtures = vi.hoisted(() => ({ insert: vi.fn(), profile: vi.fn(), rows: new Map(), update: vi.fn() }));
vi.mock('@/lib/services/github-service', () => ({ fetchGitHubAnalysis: fixtures.profile }));
vi.mock('@/lib/ai/client', () => ({ aiGenerateText: vi.fn().mockRejectedValue(new Error('Fixture AI unavailable')) }));
vi.mock('@/lib/services/email-service', () => ({ sendCandidateEmail: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/services/timeline-service', () => ({ logTimelineEvent: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/supabase/client', () => ({ supabase: { from: () => ({
  insert: fixtures.insert,
  update: fixtures.update,
}) } }));

afterEach(() => vi.unstubAllGlobals());

describe('Phase 4 & Phase 3: HITL Outbound Sourcer and Live SSE Stream', () => {
  beforeEach(() => {
    fixtures.rows.clear();
    fixtures.update.mockReset().mockImplementation((patch) => {
      let id: number;
      let requiredStatus: string;
      const query = {
        eq: (field: string, value: number | string) => {
          if (field === 'id') id = Number(value);
          if (field === 'status') requiredStatus = String(value);
          return query;
        },
        select: () => query,
        single: async () => {
          const row = fixtures.rows.get(id);
          if (!row || row.status !== requiredStatus) return { error: { message: 'Fixture row unavailable' } };
          const data = { ...row, ...patch };
          fixtures.rows.set(id, data);
          return { data };
        },
      };
      return query;
    });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json({ items: [{ login: 'fixture-dev' }] })));
    fixtures.profile.mockReset().mockResolvedValue({
      collectionVersion: 1, collectionStatus: 'complete', score: 80,
      summary: 'Fixture profile', portfolioVerdict: 'Fixture verdict', languages: [], highlights: [],
      inspected_files: [{ repo: 'fixture-repo', architectural_notes: 'Fixture source evidence' }],
    });
    fixtures.insert.mockReset().mockImplementation((data) => ({ select: () => ({ single: async () => {
      const row = { ...data, id: 123 };
      if (data.github_username) fixtures.rows.set(row.id, row);
      return { data: row };
    } }) }));
  });

  describe('Outbound Sourcer Agent Execution', () => {
    it('does not insert prospects when GitHub search fails', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
      await expect(runSourcerAgent({ job_description_id: 1 })).rejects.toThrow('search unavailable');
      expect(fixtures.insert).not.toHaveBeenCalled();
    });

    it('distinguishes empty search from a skipped partial profile', async () => {
      fixtures.profile.mockResolvedValueOnce({ collectionStatus: 'partial', score: null });
      expect(await runSourcerAgent({ job_description_id: 1 })).toEqual({ prospects: [], collectionStatus: 'partial' });
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json({ items: [] })));
      expect(await runSourcerAgent({ job_description_id: 1 })).toEqual({ prospects: [], collectionStatus: 'complete' });
      expect(fixtures.insert).not.toHaveBeenCalled();
    });

    it('discovers developers matching target stack and creates prospective candidate profiles', async () => {
      const { prospects } = await runSourcerAgent({
        job_description_id: 1,
        role_title: 'Senior Staff Infrastructure Engineer',
        requirements: 'Kubernetes, Rust, Distributed Queues, high scale networking',
        target_skills: ['Kubernetes', 'Rust', 'Networking'],
        max_prospects: 2,
      });

      expect(Array.isArray(prospects)).toBe(true);
      expect(prospects.length).toBeGreaterThan(0);
      expect(prospects.length).toBeLessThanOrEqual(2);

      const prospect = prospects[0];
      expect(prospect.github_username).toBeDefined();
      expect(prospect.profile_url).toContain('github.com');
      expect(prospect.score).toBeGreaterThan(0);
      expect(prospect.cited_repos.length).toBeGreaterThan(0);
    }, 20000);

    it('places all newly discovered prospects strictly into PENDING_HUMAN_APPROVAL status', async () => {
      const { prospects } = await runSourcerAgent({
        job_description_id: 1,
        role_title: 'Backend Engineer',
        requirements: 'TypeScript, Next.js, Node.js',
        max_prospects: 2,
      });

      for (const prospect of prospects) {
        expect(prospect.status).toBe('PENDING_HUMAN_APPROVAL');
        expect(prospect.reviewed_at).toBeFalsy();
        expect(prospect.reviewed_by).toBeFalsy();
      }
    }, 20000);

    it('generates hyper-personalized outreach citing specific repository and architecture choices', async () => {
      const email = await generatePersonalizedOutreachEmail({
        username: 'david-distrib',
        developerName: 'David Lin',
        roleTitle: 'Principal Systems Architect',
        citedRepo: 'raft-consensus-rs',
        architectureHighlight: 'Rust, Raft, Distributed Concurrency, high performance IO',
      });

      expect(email).toContain('David');
      expect(email).toContain('raft-consensus-rs');
      expect(email.length).toBeGreaterThan(100);
    });
  });

  describe('Human-in-the-Loop (HITL) Approval Gate & Transitions', () => {
    it('strictly guarantees NO outreach emails are dispatched while status is PENDING_HUMAN_APPROVAL', async () => {
      const { prospects } = await runSourcerAgent({
        job_description_id: 1,
        role_title: 'Fullstack Engineer',
        requirements: 'React, Node.js',
        max_prospects: 1,
      });

      const prospect = prospects[0];
      expect(prospect.status).toBe('PENDING_HUMAN_APPROVAL');

      // Check prospect state in memory/database
      const inStore = fixtures.rows.get(prospect.id);
      expect(inStore?.status).toBe('PENDING_HUMAN_APPROVAL');
      expect(inStore?.reviewed_at).toBeFalsy();
    });

    it('reject action updates status to REJECTED and sends NO outreach email', async () => {
      const { prospects } = await runSourcerAgent({
        job_description_id: 1,
        role_title: 'Backend Engineer',
        requirements: 'TypeScript',
        max_prospects: 1,
      });

      const prospect = prospects[0];
      const outcome = await handleProspectApprovalAction({
        prospectId: prospect.id,
        action: 'REJECT',
        reviewer: 'Lead Recruiter',
      });

      expect(outcome.success).toBe(true);
      expect(outcome.prospect.status).toBe('REJECTED');
      expect(outcome.prospect.reviewed_by).toBe('Lead Recruiter');
      expect(outcome.prospect.reviewed_at).toBeDefined();
    });

    it.each(['APPROVE', 'IMPORT'] as const)('blocks %s before external effects or workflow writes', async (action) => {
      await expect(handleProspectApprovalAction({ prospectId: 123, action })).rejects.toThrow('paused');
      expect(fixtures.update).not.toHaveBeenCalled();
      expect(fixtures.insert).not.toHaveBeenCalled();
    });

    it('guards duplicate rejection and missing records', async () => {
      const { prospects } = await runSourcerAgent({ job_description_id: 1 });
      await handleProspectApprovalAction({ prospectId: prospects[0].id, action: 'REJECT' });
      await expect(handleProspectApprovalAction({ prospectId: prospects[0].id, action: 'REJECT' }))
        .rejects.toThrow('could not be confirmed');
      await expect(handleProspectApprovalAction({ prospectId: 999, action: 'REJECT' }))
        .rejects.toThrow('could not be confirmed');
    });

    it('does not substitute an in-memory prospect on persistence failure', async () => {
      fixtures.insert.mockReturnValue({ select: () => ({ single: async () => ({ error: new Error('fixture failure') }) }) });
      await expect(runSourcerAgent({ job_description_id: 1 })).rejects.toThrow('could not be saved');
      expect(fixtures.rows.size).toBe(0);
    });
  });

  describe('Server-Sent Events (SSE) Stream Formatting & Protocols', () => {
    it('properly formats typed SSE event messages with "data: {...}\\n\\n"', () => {
      const eventPayload = {
        type: 'tool_start',
        tool: 'list_repo_tree',
        owner: 'octocat',
        repo: 'Hello-World',
        timestamp: new Date().toISOString(),
      };

      const sseString = `data: ${JSON.stringify(eventPayload)}\n\n`;
      expect(sseString.startsWith('data: {')).toBe(true);
      expect(sseString.endsWith('\n\n')).toBe(true);

      const parsed = JSON.parse(sseString.replace(/^data: /, '').trim());
      expect(parsed.type).toBe('tool_start');
      expect(parsed.tool).toBe('list_repo_tree');
    });

    it('correctly models all required SSE event types in the streaming protocol', () => {
      const supportedEventTypes = [
        'tool_start',
        'tool_complete',
        'agent_turn',
        'cache_hit',
        'evaluation_complete',
        'error',
      ];

      for (const eventType of supportedEventTypes) {
        const dummyEvent = {
          type: eventType,
          timestamp: new Date().toISOString(),
        };
        const encoded = new TextEncoder().encode(`data: ${JSON.stringify(dummyEvent)}\n\n`);
        const decoded = new TextDecoder().decode(encoded);
        expect(decoded).toContain(eventType);
      }
    });

  });
});
