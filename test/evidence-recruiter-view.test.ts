import { describe, expect, it } from 'vitest';
import { evidenceFreshness, isEvidenceSearchQueryValid, mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';

describe('approved comparison presentation', () => {
  it('shows findings only for the current approved state', () => {
    expect(mayShowComparisonEvidence('approved')).toBe(true);
    for (const status of ['pending_review', 'request_changes', 'stale', 'unavailable', 'missing']) {
      expect(mayShowComparisonEvidence(status)).toBe(false);
    }
  });
});

describe('evidence freshness presentation', () => {
  it('labels current, expired, and malformed freshness deadlines distinctly', () => {
    expect(evidenceFreshness('2026-12-12T00:00:00Z', Date.parse('2026-12-11T00:00:00Z'))).toBe('current');
    expect(evidenceFreshness('2026-12-10T00:00:00Z', Date.parse('2026-12-11T00:00:00Z'))).toBe('stale');
    expect(evidenceFreshness('unknown', Date.parse('2026-12-11T00:00:00Z'))).toBe('unknown');
  });
});

describe('evidence search query', () => {
  it('accepts bounded non-empty natural-language text only', () => {
    expect(isEvidenceSearchQueryValid('experience operating PostgreSQL')).toBe(true);
    expect(isEvidenceSearchQueryValid(' x ')).toBe(false);
    expect(isEvidenceSearchQueryValid('x'.repeat(1001))).toBe(false);
  });
});
