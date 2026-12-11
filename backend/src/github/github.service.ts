import {
  Injectable,
  BadGatewayException,
} from '@nestjs/common';
import { supabase } from '@/lib/supabase/client';
import {
  getOrAnalyzeGitHub,
  fetchGitHubAnalysis,
  getCachedGitHubProfile,
} from '@/lib/services/github-service';
import { GitHubIntelligence } from '@/lib/types';
import { logTimelineEvent } from '@/lib/services/timeline-service';
import { friendlyAIErrorMessage } from '@/lib/ai/error';

@Injectable()
export class GithubService {
  async getCachedAnalysis(candidateId: number): Promise<GitHubIntelligence | null> {
    const { data, error } = await supabase.from('candidates').select('github').eq('id', candidateId).single();
    // Candidate score columns predate the versioned evidence cache.
    return !error && data?.github ? getCachedGitHubProfile(data.github) : null;
  }

  async analyzeCandidate(candidateId: number, force = false): Promise<GitHubIntelligence> {
    try {
      const analysis = await getOrAnalyzeGitHub(candidateId, force);
      if (analysis.collectionStatus !== 'partial' && analysis.score != null) await logTimelineEvent(
        candidateId,
        'github_analyzed',
        `Score: ${analysis.score}`,
      );
      return analysis;
    } catch (error) {
      console.error('GitHub analysis failed:', error);
      throw new BadGatewayException(friendlyAIErrorMessage(error));
    }
  }

  async searchUrl(url: string): Promise<GitHubIntelligence> {
    try {
      return await fetchGitHubAnalysis(url);
    } catch (error) {
      console.error('GitHub search failed:', error);
      throw new BadGatewayException(friendlyAIErrorMessage(error));
    }
  }
}
