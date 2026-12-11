import { JobsDirectory } from '@/components/recruitment/recruitment-reads';
import { legacyHttpOperationsAvailable, legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyPage from './legacy-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ legacy?: string }> }) {
  const legacyAvailable = legacyHttpOperationsAvailable();
  const scopedAvailable = legacyOperationsAvailable();
  if (legacyAvailable && (await searchParams).legacy === '1') return <LegacyPage />;
  return <JobsDirectory legacyAvailable={legacyAvailable} scopedAvailable={scopedAvailable} />;
}
