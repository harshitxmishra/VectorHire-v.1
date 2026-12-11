import { describe, expect, it } from 'vitest';
import { mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';

describe('approved comparison presentation', () => {
  it('shows findings only for the current approved state', () => {
    expect(mayShowComparisonEvidence('approved')).toBe(true);
    for (const status of ['pending_review', 'request_changes', 'stale', 'unavailable', 'missing']) {
      expect(mayShowComparisonEvidence(status)).toBe(false);
    }
  });
});
