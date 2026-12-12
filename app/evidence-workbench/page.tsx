import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { EvidenceWorkbench } from '@/components/evidence/evidence-workbench';

export default async function EvidenceWorkbenchPage({ searchParams }: { searchParams: Promise<{ jobId?: string }> }) {
  const { jobId } = await searchParams;
  const intake = scopedOperationsAvailable() && process.env.VECTORHIRE_LOCAL_EVIDENCE_INGESTION === 'true'
    ? { resume: process.env.VECTORHIRE_LOCAL_RESUME_EXTRACTION === 'true',
        repository: process.env.VECTORHIRE_LOCAL_PUBLIC_GITHUB_INTAKE === 'true' }
    : undefined;
  return <EvidenceWorkbench initialJobId={jobId} intake={intake} />;
}
