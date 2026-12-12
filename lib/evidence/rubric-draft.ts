import type { EvidenceCriterion } from './evaluation';

const CRITERION_KEY_RE = /^[a-z][a-z0-9_-]{0,31}$/;

export function nextCriterionKey(criteria: EvidenceCriterion[]): string {
  const used = new Set(criteria.map((item) => item.key));
  let index = criteria.length + 1;
  while (used.has(`competency_${index}`)) {
    index += 1;
  }
  return `competency_${index}`;
}

export function isRubricDraftComplete(criteria: EvidenceCriterion[]) {
  if (criteria.length === 0 || criteria.length > 12) return false;
  const seenKeys = new Set<string>();
  return criteria.every((item) => {
    if (!CRITERION_KEY_RE.test(item.key) || seenKeys.has(item.key)) return false;
    seenKeys.add(item.key);
    return item.label.trim().length > 0 && item.label.trim().length <= 100
      && item.description.trim().length > 0 && item.description.trim().length <= 300
      && item.query.trim().length > 0 && item.query.trim().length <= 160;
  });
}
