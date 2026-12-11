import type { EvidenceCriterion } from './evaluation';

export function isRubricDraftComplete(criteria: EvidenceCriterion[]) {
  return criteria.length > 0 && criteria.length <= 12 && criteria.every((item) =>
    item.label.trim().length > 0 && item.label.trim().length <= 100
    && item.description.trim().length > 0 && item.description.trim().length <= 300
    && item.query.trim().length > 0 && item.query.trim().length <= 160);
}
