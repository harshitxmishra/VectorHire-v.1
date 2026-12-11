import { EvidenceWorkbench } from '@/components/evidence/evidence-workbench';

export default async function EvidenceWorkbenchPage({ searchParams }: { searchParams: Promise<{ jobId?: string }> }) {
  const { jobId } = await searchParams;
  return <EvidenceWorkbench initialJobId={jobId} />;
}
