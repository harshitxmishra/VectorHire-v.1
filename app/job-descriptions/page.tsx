import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { JobsDirectory } from '@/components/recruitment/recruitment-reads';
import { legacyHttpOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyPage from './legacy-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ legacy?: string }> }) {
  const legacyAvailable = legacyHttpOperationsAvailable();
  const scopedAvailable = scopedOperationsAvailable();
  if (legacyAvailable && (await searchParams).legacy === '1') return <LegacyPage />;
  return <JobsDirectory legacyAvailable={legacyAvailable} scopedAvailable={scopedAvailable} />;
}
