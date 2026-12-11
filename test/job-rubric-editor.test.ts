import { describe, expect, it } from 'vitest';
import { isRubricDraftComplete } from '@/lib/evidence/rubric-draft';

const criterion = { key: 'typescript', label: 'TypeScript', description: 'Build reliable TypeScript services.', query: 'TypeScript service reliability' };

describe('job rubric draft validation', () => {
  it('requires explicit complete criteria within the API limits', () => {
    expect(isRubricDraftComplete([criterion])).toBe(true);
    expect(isRubricDraftComplete([])).toBe(false);
    expect(isRubricDraftComplete([{ ...criterion, query: ' ' }])).toBe(false);
    expect(isRubricDraftComplete(Array.from({ length: 13 }, (_, i) => ({ ...criterion, key: `criterion_${i}` })))).toBe(false);
    expect(isRubricDraftComplete([{ ...criterion, description: 'x'.repeat(301) }])).toBe(false);
  });
});
