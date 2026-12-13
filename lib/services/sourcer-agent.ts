import { historicalProspect } from '@/lib/services/prospect-intelligence';
import { isCurrentGitHubCollection } from '@/lib/services/github-collection-integrity';
import { supabase } from '@/lib/supabase/client';
import { aiGenerateJSON, aiGenerateText } from '@/lib/ai/client';
import { AISchema } from '@/lib/ai/types';
import { fetchGitHubAnalysis } from '@/lib/services/github-service';
import { SourcedProspect } from '@/lib/types';

export interface SourcingRunInput {
  job_description_id: number;
  role_title?: string;
  requirements?: string;
  target_skills?: string[];
  seniority?: string;
  max_prospects?: number;
}

export interface SourcedDeveloperProfile {
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
  profileUrl: string;
  topRepo: string;
  score: number;
  citedRepos: string[];
  personalizedDraft: string;
}


async function searchGitHubDevelopers(
  query: string,
  limit = 5
): Promise<{ candidates: Array<{ username: string; avatarUrl: string | null; profileUrl: string }>; partial: boolean }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'VectorHire-Autonomous-Sourcer',
  };
  if (process.env.GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const res = await fetch(
    `https://api.github.com/search/users?q=${encodeURIComponent(query)}&per_page=${limit}`, { headers }
  );
  if (!res.ok) throw new Error('GitHub developer search unavailable.');
  const data = await res.json();
  if (!Array.isArray(data?.items)) {
    throw new Error('GitHub developer search unavailable.');
  }
  const items: { login?: string; avatar_url?: string }[] = data.items;
  const candidates = items.filter((item): item is { login: string; avatar_url?: string } =>
    typeof item?.login === 'string' && /^[a-zA-Z0-9-]+$/.test(item.login)
  ).map((item) => ({
    username: item.login,
    avatarUrl: item.avatar_url ?? null,
    profileUrl: `https://github.com/${item.login}`,
  }));
  return { candidates, partial: data.incomplete_results === true || candidates.length !== items.length };
}

/**
 * Step 3: Drafts a hyper-personalized outreach email citing a specific repository,
 * architecture choice, or recent commit from the developer's profile.
 */
export async function generatePersonalizedOutreachEmail(params: {
  developerName: string;
  username: string;
  roleTitle: string;
  citedRepo: string;
  architectureHighlight: string;
  recruiterName?: string;
}): Promise<string> {
  const {
    developerName,
    username,
    roleTitle,
    citedRepo,
    architectureHighlight,
    recruiterName = 'VectorHire Talent Team',
  } = params;

  try {
    const emailPrompt = `You are an elite Engineering Talent Partner writing a hyper-personalized, engineering-grounded cold outreach email to developer ${developerName || username}.
Target Role: ${roleTitle}
Candidate GitHub: github.com/${username}
Cited Repository: ${citedRepo}
Architecture Highlight: ${architectureHighlight}

Guidelines:
1. Subject line must reference their repository (${citedRepo}) and technical architecture.
2. Directly praise their specific architectural choice in ${citedRepo} (e.g. concurrency patterns, queue worker isolation, or test discipline).
3. Connect their concrete engineering signal directly to high-impact challenges in the ${roleTitle} role.
4. Keep the email concise (under 160 words), authentic, engineer-to-engineer tone (no generic HR fluff).
5. Sign off from ${recruiterName}.`;

    const text = await aiGenerateText({ prompt: emailPrompt });
    if (text && text.trim().length > 50) {
      return text.trim();
    }
  } catch {
    // Non-fatal fallback
  }

  return `Subject: ${roleTitle} opportunity

Hi ${developerName || username},

I found your public repository ${citedRepo} while researching engineering profiles. Would you be open to discussing the ${roleTitle} role?

Best regards,
${recruiterName}`;
}

/**
 * Executes the Autonomous Sourcing Agent:
 * Step 1: Searches GitHub for matching engineers
 * Step 2: Collects GitHub profile and repository evidence
 * Step 3: Drafts hyper-personalized outreach citing specific repository architecture
 * Step 4: Inserts prospects into PENDING_HUMAN_APPROVAL queue (NEVER auto-sends)
 */
export async function runSourcerAgent(
  input: SourcingRunInput
): Promise<{ prospects: SourcedProspect[]; collectionStatus: 'complete' | 'partial' }> {
  const {
    job_description_id,
    role_title = 'Senior Distributed Systems Engineer',
    requirements = 'TypeScript, Node.js, PostgreSQL, Redis, BullMQ',
    max_prospects = 3,
  } = input;

  // Step 1: Search GitHub
  const query = `language:TypeScript ${requirements.split(',')[0]?.trim() || 'Node'}`;
  const { candidates, partial: searchPartial } = await searchGitHubDevelopers(query, max_prospects);

  const results: SourcedProspect[] = [];
  let partial = searchPartial;

  for (const cand of candidates.slice(0, max_prospects)) {
    const intel = await fetchGitHubAnalysis(cand.profileUrl).catch(() => null);
    const score = intel?.score;
    const evidence = intel?.inspected_files?.[0];
    if (!isCurrentGitHubCollection(intel) || intel.collectionStatus !== 'complete' || score == null || !evidence) {
      partial = true;
      continue;
    }
    const topRepo = evidence.repo;
    const draftEmail = await generatePersonalizedOutreachEmail({
      developerName: cand.username,
      username: cand.username,
      roleTitle: role_title,
      citedRepo: topRepo,
      architectureHighlight: evidence.architectural_notes,
    });

    // Step 4: Insert prospect with strict PENDING_HUMAN_APPROVAL status
    const prospectData: Omit<SourcedProspect, 'id'> = {
      created_at: new Date().toISOString(),
      job_description_id,
      github_username: cand.username,
      full_name: cand.username,
      avatar_url: cand.avatarUrl,
      profile_url: cand.profileUrl,
      score,
      cited_repos: [topRepo],
      personalized_email_draft: draftEmail,
      status: 'PENDING_HUMAN_APPROVAL', // Strict HITL gate
    };

    const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
    const workspaceId = await getVerifiedWorkspaceId();
    const { data, error } = await supabase
      .from('sourced_prospects')
      .insert((workspaceId ? { ...prospectData, workspace_id: workspaceId } : prospectData) as typeof prospectData)
      .select()
      .single();
    if (error || !data) throw new Error('Sourced prospect could not be saved.');
    results.push(data as SourcedProspect);
  }

  return { prospects: results, collectionStatus: partial ? 'partial' : 'complete' };
}

/** Reject a pending prospect using a single confirmed state change. */
export async function handleProspectApprovalAction(params: {
  prospectId: number;
  action: 'APPROVE' | 'REJECT' | 'IMPORT';
  customEmailBody?: string;
  reviewer?: string;
}): Promise<{ success: true; prospect: SourcedProspect }> {
  if (params.action !== 'REJECT') {
    throw new Error('Outreach and importing are paused until duplicate-safe execution is available.');
  }

  const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
  const workspaceId = await getVerifiedWorkspaceId();
  let query = supabase
    .from('sourced_prospects')
    .update({
      status: 'REJECTED',
      reviewed_at: new Date().toISOString(),
      reviewed_by: params.reviewer ?? null,
    })
    .eq('id', params.prospectId)
    .eq('status', 'PENDING_HUMAN_APPROVAL');
  if (workspaceId) query = query.eq('workspace_id', workspaceId);
  const { data, error } = await query
    .select()
    .single();

  if (error || !data || data.status !== 'REJECTED') {
    throw new Error('Prospect rejection could not be confirmed. Refresh the prospect before retrying.');
  }
  return { success: true, prospect: historicalProspect(data) };
}
