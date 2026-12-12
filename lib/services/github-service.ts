import { GITHUB_COLLECTION_VERSION, isCurrentGitHubCollection } from '@/lib/services/github-collection-integrity';
import { supabase } from '@/lib/supabase/client';
import { GitHubIntelligence, GitHubSubScores, DeepRepoAnalysis } from '@/lib/types';
import {
  computeContentHash,
  getCachedGitHubIntelligence,
  setCachedGitHubIntelligence,
} from '@/lib/services/cache-service';
import {
  runRepoInterrogation,
  list_repo_tree,
  read_file_chunk,
  get_recent_prs,
  check_test_coverage,
  RepoInterrogationResult,
} from '@/lib/services/repo-interrogator';

export {
  list_repo_tree,
  read_file_chunk,
  get_recent_prs,
  check_test_coverage,
  runRepoInterrogation,
  type RepoInterrogationResult,
};


export function extractUsername(input: string): string | null {
  const trimmed = input.trim().replace(/\/$/, '');
  const urlMatch = trimmed.match(/github\.com\/([A-Za-z0-9_-]+)/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9_-]+$/.test(trimmed)) return trimmed;
  return null;
}

export interface GhRepo {
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  updated_at: string;
  created_at: string;
  fork: boolean;
  topics?: string[];
  default_branch?: string;
}

export interface GhCommit {
  message: string;
  date: string;
}

async function ghFetch(url: string, allowNotFound = false) {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(url, { headers });
  if (allowNotFound && res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GitHub API request failed (${res.status}): ${url}`);
  }
  return res.json();
}

/**
 * Grades a README content for engineering depth (0-20 score).
 * Evaluates: architecture clarity, setup instructions, live demo/API docs, engineering design.
 */
export function gradeReadme(readmeText: string | null | undefined): { score: number; signals: string[] } {
  if (!readmeText || readmeText.trim().length < 50) {
    return { score: 3, signals: ['Minimal or missing README'] };
  }

  let score = 5;
  const signals: string[] = [];
  const lower = readmeText.toLowerCase();

  // Architecture / Design discussion
  if (/architecture|design|data flow|component|diagram|overview|system design/.test(lower)) {
    score += 5;
    signals.push('Detailed architecture & system design documented');
  }

  // Setup / Quickstart instructions
  if (/installation|getting started|setup|prerequisites|run|npm install|docker-compose|docker run|cargo build|pip install/.test(lower)) {
    score += 4;
    signals.push('Clear setup & build instructions');
  }

  // Live demo or deployment link
  if (/https?:\/\/[^\s]+(\.vercel\.app|\.onrender\.com|\.app|\.io|\.com|\.dev)/.test(readmeText) || /live demo|demo url|try it/i.test(readmeText)) {
    score += 3;
    signals.push('Live interactive deployment or demo link provided');
  }

  // Engineering depth / testing / API specs
  if (/test|coverage|ci\/cd|api reference|endpoints|swagger|graphql|benchmark/.test(lower)) {
    score += 3;
    signals.push('Production engineering depth (tests, CI, API specifications)');
  }

  return { score: Math.min(20, score), signals };
}

/**
 * Assesses commit message hygiene and consistency over 6-12 months.
 */
export function analyzeCommitQuality(commits: GhCommit[]): {
  consistencyScore: number;
  hygieneRatio: number;
  recentCount: number;
} {
  if (!commits || commits.length === 0) {
    return { consistencyScore: 4, hygieneRatio: 0, recentCount: 0 };
  }

  const now = Date.now();
  const sixMonthsAgo = now - 180 * 24 * 60 * 60 * 1000;
  const twelveMonthsAgo = now - 365 * 24 * 60 * 60 * 1000;

  const activeInLast6Months = commits.filter((c) => new Date(c.date).getTime() > sixMonthsAgo).length;
  const activeInLast12Months = commits.filter((c) => new Date(c.date).getTime() > twelveMonthsAgo).length;

  // Conventional commit prefixes: feat:, fix:, refactor:, test:, docs:, chore:, ci:
  const conventionalRegex = /^(feat|fix|refactor|test|docs|chore|ci|perf|style|build)(\([a-z0-9_-]+\))?:\s+.+/i;
  // Low-effort patterns: "update", "fix", "wip", "test", "commit"
  const lowEffortRegex = /^(update|fix|test|wip|temp|changes?|first commit|\.)$/i;

  let goodMessages = 0;
  for (const c of commits) {
    const msg = c.message.trim();
    if (conventionalRegex.test(msg) || (msg.length >= 15 && !lowEffortRegex.test(msg))) {
      goodMessages++;
    }
  }

  const hygieneRatio = Math.round((goodMessages / commits.length) * 100);

  let consistencyScore = 4;
  if (activeInLast6Months >= 5) consistencyScore += 8;
  else if (activeInLast12Months >= 5) consistencyScore += 4;

  if (hygieneRatio >= 70) consistencyScore += 8;
  else if (hygieneRatio >= 40) consistencyScore += 4;

  return {
    consistencyScore: Math.min(20, consistencyScore),
    hygieneRatio,
    recentCount: activeInLast6Months,
  };
}

/**
 * Computes the 5-subscore GitHub Engineering Signal Score (0-100).
 */
export function computeEngineeringSignalScore(params: {
  ownRepos: GhRepo[];
  totalPublicRepos: number;
  repoAnalyses: DeepRepoAnalysis[];
  totalStars: number;
}): { score: number; subScores: GitHubSubScores } {
  const { ownRepos, totalPublicRepos, repoAnalyses, totalStars } = params;

  // 1. Repo Originality (0-20)
  const originalRatio = totalPublicRepos > 0 ? ownRepos.length / totalPublicRepos : 0;
  let repoOriginality = Math.round(originalRatio * 14);
  if (totalStars >= 5) repoOriginality += 3;
  if (totalStars >= 20) repoOriginality += 3;
  repoOriginality = Math.min(20, Math.max(2, repoOriginality));

  // 2. Code Depth (0-20)
  let codeDepth = 4;
  const hasTests = repoAnalyses.some((r) => r.hasTests);
  const hasDocker = repoAnalyses.some((r) => r.hasDockerfile);
  const hasCi = repoAnalyses.some((r) => r.hasCi);
  if (hasTests) codeDepth += 6;
  if (hasDocker) codeDepth += 5;
  if (hasCi) codeDepth += 5;
  codeDepth = Math.min(20, codeDepth);

  // 3. Commit Consistency (0-20)
  const avgHygiene = repoAnalyses.length > 0
    ? repoAnalyses.reduce((acc, r) => acc + r.commitHygieneRatio, 0) / repoAnalyses.length
    : 0;
  const totalRecent = repoAnalyses.reduce((acc, r) => acc + r.recentCommitCount, 0);
  let commitConsistency = 4;
  if (totalRecent >= 15) commitConsistency += 8;
  else if (totalRecent >= 5) commitConsistency += 4;
  if (avgHygiene >= 60) commitConsistency += 8;
  else if (avgHygiene >= 30) commitConsistency += 4;
  commitConsistency = Math.min(20, commitConsistency);

  // 4. Documentation / README Quality (0-20)
  const avgReadmeScore = repoAnalyses.length > 0
    ? repoAnalyses.reduce((acc, r) => acc + r.readmeScore, 0) / repoAnalyses.length
    : 4;
  const readmeQuality = Math.min(20, Math.round(avgReadmeScore));

  // 5. Stack Alignment (0-20)
  const languages = new Set<string>();
  ownRepos.forEach((r) => { if (r.language) languages.add(r.language.toLowerCase()); });
  let stackAlignment = 4;
  const modernStacks = ['typescript', 'javascript', 'python', 'go', 'rust', 'java', 'c++'];
  const matchedStacks = modernStacks.filter((s) => languages.has(s)).length;
  stackAlignment += Math.min(10, matchedStacks * 4);
  if (ownRepos.some((r) => (r.description ?? '').toLowerCase().includes('api') || (r.description ?? '').toLowerCase().includes('database'))) {
    stackAlignment += 3;
  }
  if (ownRepos.some((r) => (r.description ?? '').toLowerCase().includes('fullstack') || (r.description ?? '').toLowerCase().includes('agent'))) {
    stackAlignment += 3;
  }
  stackAlignment = Math.min(20, stackAlignment);

  const totalScore = Math.min(100, codeDepth + commitConsistency + readmeQuality + repoOriginality + stackAlignment);

  return {
    score: totalScore,
    subScores: {
      codeDepth,
      commitConsistency,
      readmeQuality,
      repoOriginality,
      stackAlignment,
    },
  };
}

function profileCacheKey(username: string): string {
  return computeContentHash(`gh-profile-i4-${username.toLowerCase()}`);
}

export async function getCachedGitHubProfile(githubUrl: string): Promise<GitHubIntelligence | null> {
  const username = extractUsername(githubUrl);
  if (!username) return null;
  const cached = await getCachedGitHubIntelligence(profileCacheKey(username));
  return isCurrentGitHubCollection(cached) && cached.collectionStatus === 'complete' ? cached : null;
}

export async function fetchGitHubAnalysis(githubUrl: string, force = false): Promise<GitHubIntelligence> {
  const username = extractUsername(githubUrl);
  if (!username) {
    throw new Error('Could not extract a GitHub username from the provided URL.');
  }

  // Check cache first for rapid sub-second response
  const profileHash = profileCacheKey(username);
  const cached = force ? null : await getCachedGitHubProfile(githubUrl);
  if (cached) {
    return cached;
  }

  const [user, repos]: [any, GhRepo[]] = await Promise.all([
    ghFetch(`https://api.github.com/users/${username}`),
    ghFetch(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated`),
  ]);
  if (!Number.isInteger(user?.public_repos) || !Array.isArray(repos)) {
    throw new Error('GitHub profile collection unavailable.');
  }
  let partial = user.public_repos > repos.length;

  const ownRepos = (repos ?? []).filter((r) => !r.fork);

  if (ownRepos.length === 0) {
    const emptyResult: GitHubIntelligence = {
      collectionVersion: GITHUB_COLLECTION_VERSION,
      collectionStatus: partial ? 'partial' : 'complete',
      score: null,
      summary: 'GitHub profile exists but has no original repositories in the collected results.',
      languages: [],
      portfolioVerdict: 'No original repositories in collected results',
      highlights: ['No original public repositories detected on profile'],
      strongestRepo: null,
      topRepos: [],
    };
    if (!partial) await setCachedGitHubIntelligence(profileHash, username, emptyResult);
    return emptyResult;
  }

  // Top 5 active original repositories
  const top5 = ownRepos
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 5);

  const repoAnalyses: DeepRepoAnalysis[] = [];
  let totalStars = 0;
  const languageCounts: Record<string, number> = {};

  for (const repo of ownRepos) {
    if (repo.language) languageCounts[repo.language] = (languageCounts[repo.language] ?? 0) + 1;
    totalStars += repo.stargazers_count;
  }

  // Inspect top repos for commits, README, tests, Docker, CI
  for (const repo of top5) {
    const base = `https://api.github.com/repos/${username}/${encodeURIComponent(repo.name)}`;
    const [readme, commits, tree] = await Promise.allSettled([
      ghFetch(`${base}/readme`, true),
      ghFetch(`${base}/commits?per_page=30`),
      list_repo_tree(username, repo.name),
    ]);
    if (commits.status !== 'fulfilled' || tree.status !== 'fulfilled' || !Array.isArray(commits.value)) {
      partial = true;
      continue;
    }
    const files = tree.value.filter((item) => item.type === 'blob').map((item) => item.path);
    const hasReadmeFile = files.some((path) => /(?:^|\/)readme(?:\.[^/]+)?$/i.test(path));
    const readmeAvailable = readme.status === 'fulfilled' && readme.value?.encoding === 'base64'
      && typeof readme.value.content === 'string';
    const confirmedNoReadme = !hasReadmeFile && readme.status === 'fulfilled' && readme.value === null;
    if (!readmeAvailable && !confirmedNoReadme) {
      partial = true;
      continue;
    }
    const readmeText = readmeAvailable ? Buffer.from(readme.value.content, 'base64').toString('utf-8') : '';
    const { score: readmeScore } = gradeReadme(readmeText);
    const { hygieneRatio, recentCount } = analyzeCommitQuality(commits.value
      .filter((item) => typeof item.commit?.message === 'string')
      .map((item) => ({ message: item.commit.message, date: item.commit.author?.date ?? '' })));
    const hasTests = files.some((path) => /(?:^|\/)(?:tests?|__tests__)\/|\.(test|spec)\./i.test(path));
    const hasDockerfile = files.some((path) => /(?:^|\/)Dockerfile(?:\.|$)/i.test(path));
    const hasCi = files.some((path) => path.startsWith('.github/workflows/'));

    repoAnalyses.push({
      name: repo.name,
      isFork: repo.fork,
      language: repo.language,
      stars: repo.stargazers_count,
      hasReadme: !!readmeText,
      readmeScore,
      hasTests,
      hasDockerfile,
      hasCi,
      recentCommitCount: recentCount,
      commitHygieneRatio: hygieneRatio,
    });
  }

  const { score: engineeringSignalScore, subScores } = computeEngineeringSignalScore({
    ownRepos,
    totalPublicRepos: user.public_repos ?? ownRepos.length,
    repoAnalyses,
    totalStars,
  });

  const topLanguages = Object.entries(languageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([lang]) => lang);

  const strongestRepo = [...ownRepos].sort(
    (a, b) => b.stargazers_count - a.stargazers_count
  )[0];

  const highlights = [
    `GitHub Engineering Signal Score: ${engineeringSignalScore}/100 across ${ownRepos.length} original repos`,
    `Code Depth (${subScores.codeDepth}/20) & Commit Consistency (${subScores.commitConsistency}/20)`,
    `Top original projects: ${top5.map((r) => r.name).slice(0, 3).join(', ')}`,
    `Primary languages reported by GitHub: ${topLanguages.join(', ') || 'Unavailable'}`,
  ];

  let portfolioVerdict = 'Mid-Level Engineering Maturity';
  if (engineeringSignalScore >= 85) portfolioVerdict = 'High-Caliber Principal / Senior Signal';
  else if (engineeringSignalScore >= 70) portfolioVerdict = 'Strong Production-Ready Engineering Signal';
  else if (engineeringSignalScore < 50) portfolioVerdict = 'Early / Academic Portfolio';

  const summary = `Candidate maintains ${ownRepos.length} original repositories with verified focus on ${topLanguages.join(', ') || 'no reported languages'}. Commit hygiene and production architecture show a ${engineeringSignalScore}/100 engineering signal rating.`;

  let interrogation: RepoInterrogationResult | null = null;
  try {
    interrogation = await runRepoInterrogation({
      githubUrl,
      strongestRepo: strongestRepo.name,
      force,
    });
  } catch {
    partial = true;
  }

  partial ||= interrogation?.collectionStatus !== 'complete';
  const intelligence: GitHubIntelligence = {
    collectionVersion: GITHUB_COLLECTION_VERSION,
    collectionStatus: partial ? 'partial' : 'complete',
    score: partial ? null : engineeringSignalScore,
    subScores: partial ? undefined : subScores,
    summary: partial ? 'Partial GitHub collection. Some evidence is unavailable; no score was issued.' : summary,
    languages: topLanguages,
    portfolioVerdict: partial ? 'Partial collection' : portfolioVerdict,
    highlights: partial ? highlights.slice(2) : highlights,
    strongestRepo: strongestRepo.name,
    topRepos: repoAnalyses,
    inspected_files: interrogation?.inspected_files,
    line_specific_interview_questions: interrogation?.line_specific_interview_questions,
    tool_traces: interrogation?.tool_traces,
  };

  // Cache result for 7 days
  if (!partial) await setCachedGitHubIntelligence(profileHash, username, intelligence);

  return intelligence;
}

export async function getOrAnalyzeGitHub(candidateId: number, force = false): Promise<GitHubIntelligence> {
  const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
  const workspaceId = await getVerifiedWorkspaceId();
  let query = supabase
    .from('candidates')
    .select('github')
    .eq('id', candidateId);
  if (workspaceId) query = query.eq('workspace_id', workspaceId);
  const { data: candidate, error } = await query.single();

  if (error) {
    throw new Error(`Failed to load candidate: ${error.message}`);
  }

  if (!candidate) {
    throw new Error('Candidate not found.');
  }

  if (!candidate.github) {
    throw new Error('Candidate has no GitHub profile URL.');
  }

  return fetchGitHubAnalysis(candidate.github, force);
}
