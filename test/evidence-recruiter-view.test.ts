import { describe, expect, it } from 'vitest';
import { isEvidenceSearchQueryValid, mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';

describe('approved comparison presentation', () => {
  it('shows findings only for the current approved state', () => {
    expect(mayShowComparisonEvidence('approved')).toBe(true);
    for (const status of ['pending_review', 'request_changes', 'stale', 'unavailable', 'missing']) {
      expect(mayShowComparisonEvidence(status)).toBe(false);
    }
  });
});

describe('evidence search query', () => {
  it('accepts bounded non-empty natural-language text only', () => {
    expect(isEvidenceSearchQueryValid('experience operating PostgreSQL')).toBe(true);
    expect(isEvidenceSearchQueryValid(' x ')).toBe(false);
    expect(isEvidenceSearchQueryValid('x'.repeat(1001))).toBe(false);
  });
});
