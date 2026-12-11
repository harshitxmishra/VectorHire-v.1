export function mayShowComparisonEvidence(reviewStatus: string): boolean {
  return reviewStatus === 'approved';
}
