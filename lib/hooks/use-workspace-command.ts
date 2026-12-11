'use client';

import { useRef, useState } from 'react';
import { fetchWithAuth } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';

export type WorkspaceCommand = {
  endpoint: string;
  method: 'POST' | 'PATCH';
  body: Record<string, unknown>;
};

type CommandState<T> =
  | { outcome: 'idle' | 'pending' }
  | { outcome: 'confirmed'; result: T }
  | { outcome: 'failed' | 'unknown'; message: string };

export function useWorkspaceCommand<T>(workspaceId: string, validate: (body: unknown) => T | null) {
  const active = useRef(false);
  const pending = useRef<WorkspaceCommand | null>(null);
  const [state, setState] = useState<CommandState<T>>({ outcome: 'idle' });

  async function execute(command: WorkspaceCommand) {
    if (active.current) return;
    active.current = true;
    const retrying = pending.current === command;
    pending.current = command;
    setState({ outcome: 'pending' });
    try {
      const response = await fetchWithAuth(command.endpoint, {
        method: command.method,
        headers: { 'content-type': 'application/json', [WORKSPACE_HEADER]: workspaceId },
        body: JSON.stringify(command.body),
      });
      if (response.status >= 500 || response.status === 408 || (!response.ok && retrying)) {
        throw new Error('Confirmation unavailable');
      }
      if (!response.ok) {
        pending.current = null;
        setState({
          outcome: 'failed',
          message: response.status === 409 ? 'The record changed or conflicts with an existing record. Reload before submitting again.'
            : response.status === 401 || response.status === 403 ? 'Your session or workspace role does not allow this action.'
              : 'The action was rejected. Review the submitted values and current record.',
        });
        return;
      }
      const result = validate(await response.json());
      if (result === null) throw new Error('Invalid confirmation');
      pending.current = null;
      setState({ outcome: 'confirmed', result });
    } catch {
      setState({ outcome: 'unknown', message: 'Confirmation is unavailable. Retry the same request to check its outcome.' });
    } finally {
      active.current = false;
    }
  }

  return {
    state,
    execute,
    retry: () => { if (pending.current) void execute(pending.current); },
  };
}
