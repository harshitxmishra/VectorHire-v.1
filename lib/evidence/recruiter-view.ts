export function mayShowComparisonEvidence(reviewStatus: string): boolean {
  return reviewStatus === 'approved';
}

export function isEvidenceSearchQueryValid(query: string): boolean {
  const length = query.trim().length;
  return length >= 2 && length <= 1000;
}

export function evidenceFreshness(freshUntil: string, now = Date.now()): 'current' | 'stale' | 'unknown' {
  const deadline = Date.parse(freshUntil);
  if (!Number.isFinite(deadline)) return 'unknown';
  return deadline <= now ? 'stale' : 'current';
}
