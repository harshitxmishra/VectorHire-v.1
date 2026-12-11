import { expect, it } from 'vitest';
import { retainSelected, selectorUrl } from '@/lib/evidence/workbench-selectors';

it.each(['jobs', 'candidates'] as const)('delegates %s search with a bounded response', (kind) => {
  const url = new URL(selectorUrl(kind, '  Fixture & 151  '), 'http://localhost');
  expect(url.pathname).toBe(kind === 'jobs' ? '/api/v1/recruitment-reads/jobs' : '/api/v1/candidate-directory');
  expect(url.searchParams.get('search')).toBe('Fixture & 151');
  expect(url.searchParams.get('limit')).toBe('20');
});

it('keeps selections outside the current results, without duplicating matches', () => {
  expect(retainSelected([{ id: 151, label: 'Current' }], [
    { id: 151, label: 'Previous' }, { id: 160, label: 'Compared' }, { id: 160, label: 'Compared' },
  ])).toEqual([{ id: 151, label: 'Current' }, { id: 160, label: 'Compared' }]);
  expect(retainSelected([], [{ id: 160 }])).toEqual([{ id: 160 }]);
});
