import type { GitHubIntelligence } from '@/lib/types';

export const GITHUB_COLLECTION_VERSION = 1;

export function isCurrentGitHubCollection(value: unknown): value is GitHubIntelligence {
  if (!value || typeof value !== 'object') return false;
  const result = value as GitHubIntelligence;
  const score = result.score;
  return result.collectionVersion === GITHUB_COLLECTION_VERSION
    && (result.collectionStatus === 'complete' || result.collectionStatus === 'partial')
    && (score === null || (result.collectionStatus === 'complete'
      && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100))
    && typeof result.summary === 'string' && !!result.summary.trim()
    && typeof result.portfolioVerdict === 'string'
    && Array.isArray(result.languages) && result.languages.every((item) => typeof item === 'string')
    && Array.isArray(result.highlights) && result.highlights.every((item) => typeof item === 'string');
}
