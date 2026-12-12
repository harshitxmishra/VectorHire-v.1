import { describe, expect, it } from 'vitest';
import { evidenceFreshness, isEvidenceSearchQueryValid, mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';
import { isRubricDraftComplete, nextCriterionKey } from '@/lib/evidence/rubric-draft';

describe('rubric draft validation and key generation', () => {
  it('generates collision-free criterion keys when existing keys have gaps', () => {
    const criteria = [
      { key: 'competency_1', label: 'SQL', description: 'Postgres ops', query: 'postgres' },
      { key: 'competency_3', label: 'Auth', description: 'RBAC', query: 'rbac' },
    ];
    expect(nextCriterionKey(criteria)).toBe('competency_4');
  });

  it('rejects duplicate or malformed criterion keys', () => {
    const duplicate = [
      { key: 'competency_1', label: 'SQL', description: 'Postgres ops', query: 'postgres' },
      { key: 'competency_1', label: 'Auth', description: 'RBAC', query: 'rbac' },
    ];
    const invalidKey = [
      { key: 'Invalid Key!', label: 'SQL', description: 'Postgres ops', query: 'postgres' },
    ];
    expect(isRubricDraftComplete(duplicate)).toBe(false);
    expect(isRubricDraftComplete(invalidKey)).toBe(false);
  });
});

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
