export function mayShowComparisonEvidence(reviewStatus: string): boolean {
  return reviewStatus === 'approved';
}

export function isEvidenceSearchQueryValid(query: string): boolean {
  const length = query.trim().length;
  return length >= 2 && length <= 1000;
}
