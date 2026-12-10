import { JobReadView } from '@/components/recruitment/recruitment-reads';
import { legacyHttpOperationsAvailable, legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyPage from './legacy-page';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ legacy?: string }>;
}) {
  const legacyAvailable = legacyHttpOperationsAvailable();
  const scopedAvailable = legacyOperationsAvailable();
  if (legacyAvailable && (await searchParams).legacy === '1') return <LegacyPage />;
  return <JobReadView id={(await params).id} legacyAvailable={legacyAvailable} scopedAvailable={scopedAvailable} />;
}
