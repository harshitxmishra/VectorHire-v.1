import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { CandidateDetailView } from '@/components/candidates/candidate-read-views';
import { legacyHttpOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import LegacyDossier from './legacy-dossier';

export default async function CandidatePage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ legacy?: string }> }) {
  const [{ id }, input] = await Promise.all([params, searchParams]);
  const legacyAvailable = legacyHttpOperationsAvailable();
  const scopedAvailable = scopedOperationsAvailable();
  if (legacyAvailable && input.legacy === '1') return <LegacyDossier />;
  return <CandidateDetailView id={id} legacyAvailable={legacyAvailable} scopedAvailable={scopedAvailable} />;
}
