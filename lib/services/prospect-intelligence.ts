import type { SourcedProspect } from '@/lib/types';

export function historicalProspect(prospect: SourcedProspect): SourcedProspect {
  return {
    ...prospect,
    intelligence_status: 'historical_unverified',
    score: null,
    cited_repos: [],
    personalized_email_draft: '',
  };
}
