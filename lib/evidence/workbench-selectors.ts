import { CANDIDATE_READ_ENDPOINT } from '@/lib/repositories/candidate-read-contract';
import { RECRUITMENT_READS } from '@/lib/repositories/recruitment-read-contract';

export function selectorUrl(kind: 'jobs' | 'candidates', search: string): string {
  const query = new URLSearchParams({ page: '1', limit: '20', search: search.trim() });
  if (kind === 'candidates') {
    query.set('sortBy', 'full_name');
    query.set('sortOrder', 'asc');
  }
  return `${kind === 'jobs' ? RECRUITMENT_READS + '/jobs' : CANDIDATE_READ_ENDPOINT}?${query}`;
}

export function retainSelected<T extends { id: number }>(matches: T[], selected: T[]): T[] {
  const records = new Map(matches.map((record) => [record.id, record]));
  for (const record of selected) {
    if (!records.has(record.id)) records.set(record.id, record);
  }
  return [...records.values()];
}
