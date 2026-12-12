import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { CandidateDirectory } from '@/components/candidates/candidate-read-views';
import { legacyHttpOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyDirectory from './legacy-directory';

export default async function CandidatesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const input = await searchParams;
  const legacyAvailable = legacyHttpOperationsAvailable();
  const scopedAvailable = scopedOperationsAvailable();
  if (legacyAvailable && input.legacy === '1') return <LegacyDirectory />;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (key === 'legacy' || value === undefined) continue;
    for (const item of typeof value === 'string' ? [value] : value) params.append(key, item);
  }
  return <CandidateDirectory query={params.toString()} legacyAvailable={legacyAvailable} scopedAvailable={scopedAvailable} />;
}
