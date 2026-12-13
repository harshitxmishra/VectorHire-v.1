import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGitHubAnalysis, getOrAnalyzeGitHub } from '@/lib/services/github-service';

const fixture = vi.hoisted(() => ({
  cacheGet: vi.fn(),
  cacheSet: vi.fn(),
  update: vi.fn(),
  repo: vi.fn(),
  tree: vi.fn(),
}));

vi.mock('@/lib/services/cache-service', () => ({
  computeContentHash: (input: string) => input,
  getCachedGitHubIntelligence: fixture.cacheGet,
  setCachedGitHubIntelligence: fixture.cacheSet,
}));
vi.mock('@/lib/services/repo-interrogator', () => ({
  runRepoInterrogation: fixture.repo,
  list_repo_tree: fixture.tree,
}));
vi.mock('@/lib/supabase/client', () => ({
  supabase: { from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({
      data: { github: 'fixture', github_score: 99, github_last_analyzed: new Date().toISOString() },
    }) }) }),
    update: fixture.update,
  }) },
}));

const repos = [{
  name: 'fixture-repo', language: 'TypeScript', stargazers_count: 1, fork: false,
  updated_at: '2025-05-01', created_at: '2025-01-01', description: 'Contains the word tests',
}];

function githubFetch(failCommits = false) {
  return vi.fn(async (url: string) => {
    if (url.includes('/users/fixture/repos')) return Response.json(repos);
    if (url.includes('/users/fixture')) return Response.json({ public_repos: 1 });
    if (url.endsWith('/readme')) return Response.json({
      encoding: 'base64', content: Buffer.from('# Fixture repository').toString('base64'),
    });
    if (url.includes('/commits?')) {
      if (failCommits) return new Response(null, { status: 429 });
      return Response.json([]);
    }
    throw new Error('Unmatched fixture URL');
  });
}

describe('GitHub production collection integrity', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fixture.tree.mockResolvedValue([{ type: 'blob', path: 'src/main.ts' }]);
    fixture.repo.mockResolvedValue({ collectionStatus: 'complete', inspected_files: [] });
    fixture.update.mockReturnValue({ eq: async () => ({}) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('rejects an upstream profile failure and ignores unversioned cached evidence', async () => {
    fixture.cacheGet.mockResolvedValue({ score: 99 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    await expect(getOrAnalyzeGitHub(1)).rejects.toThrow();
    expect(fixture.cacheGet).toHaveBeenCalledWith('gh-profile-i4-fixture');
    expect(fixture.cacheSet).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
  });

  it('returns unscored partial evidence without persisting it when commits are unavailable', async () => {
    vi.stubGlobal('fetch', githubFetch(true));
    const result = await getOrAnalyzeGitHub(1);
    expect(result).toMatchObject({ collectionStatus: 'partial', score: null, languages: ['TypeScript'] });
    expect(result.highlights.join(' ')).not.toContain('/100');
    expect(fixture.cacheSet).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
  });

  it('caches a complete collection without rewriting archived fields or inferring tests from repository descriptions', async () => {
    vi.stubGlobal('fetch', githubFetch());
    const result = await getOrAnalyzeGitHub(1);
    expect(result).toMatchObject({ collectionStatus: 'complete' });
    expect(result.topRepos?.[0]).toMatchObject({ hasTests: false, recentCommitCount: 0 });
    expect(fixture.cacheSet).toHaveBeenCalledOnce();
    expect(fixture.update).not.toHaveBeenCalled();
  });
});

