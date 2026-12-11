import { expect, it } from 'vitest';
import { workspaceReadKey } from '@/lib/hooks/use-workspace-read';

it('cannot reuse a URL result across workspace, user or pending selection changes', () => {
  const url = '/api/v1/candidate-directory';
  const cached = workspaceReadKey(url, 'first-user', 'first-workspace', false);
  expect(cached).not.toBeNull();
  expect(workspaceReadKey(url, 'first-user', 'second-workspace', false)).not.toBe(cached);
  expect(workspaceReadKey(url, 'second-user', 'first-workspace', false)).not.toBe(cached);
  expect(workspaceReadKey(url, 'first-user', 'first-workspace', true)).toBeNull();
  expect(workspaceReadKey(url, 'first-user', null, false)).toBeNull();
});
