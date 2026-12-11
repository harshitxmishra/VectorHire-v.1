import type { AISchema } from './types';

export function hasEvidenceText(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim()
    && !/^(?:n\/?a|none|unknown|unavailable|not available)[.!]?$/i.test(value.trim())
    && !/^(?:no (?:readable )?text\b|(?:i\s+)?(?:cannot|can’t|can't|am unable to)\s+(?:extract|read|access|process)\b)/i.test(value.trim());
}

export function matchesAISchema(value: unknown, schema: AISchema): boolean {
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const record = value as Record<string, unknown>;
      return (schema.required ?? []).every((key) => Object.prototype.hasOwnProperty.call(record, key))
        && Object.entries(schema.properties ?? {}).every(([key, field]) =>
          !Object.prototype.hasOwnProperty.call(record, key) || matchesAISchema(record[key], field));
    }
    case 'array':
      return Array.isArray(value) && (!schema.items || value.every((item) => matchesAISchema(item, schema.items!)));
    case 'string':
      return typeof value === 'string' && !!value.trim();
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        && (schema.minimum === undefined || value >= schema.minimum)
        && (schema.maximum === undefined || value <= schema.maximum);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

export function hasMatchEvidence(candidate: {
  resume_text?: unknown;
  best_ai_project?: unknown;
  research_work?: unknown;
  test_la?: unknown;
  test_code?: unknown;
}): boolean {
  return [candidate.resume_text, candidate.best_ai_project, candidate.research_work].some(hasEvidenceText)
    || [candidate.test_la, candidate.test_code].some((score) => typeof score === 'number' && Number.isFinite(score));
}
