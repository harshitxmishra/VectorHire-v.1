import { RecruitmentOverviewView } from '@/components/recruitment/recruitment-reads';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyPage from './legacy-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ legacy?: string }> }) {
  const legacyAvailable = legacyOperationsAvailable();
  if (legacyAvailable && (await searchParams).legacy === '1') return <LegacyPage />;
  return <RecruitmentOverviewView legacyAvailable={legacyAvailable} analytics={false} />;
}
