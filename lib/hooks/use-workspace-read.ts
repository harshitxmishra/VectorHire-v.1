'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/context/auth-context';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';

type ReadState<T> = { key: string; result: T } | { key: string; error: string };

export function workspaceReadKey(url: string | null, subject: string | undefined, workspaceId: string | null, pending: boolean) {
  return url && subject && workspaceId && !pending ? JSON.stringify([subject, workspaceId, url]) : null;
}

export function useWorkspaceRead<T>(url: string | null) {
  const { loading, user, workspaceId, workspacePending } = useAuth();
  const key = workspaceReadKey(url, user?.id, workspaceId, workspacePending);
  const [state, setState] = useState<ReadState<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url || !key || !workspaceId) return;
    const endpoint = url;
    const requestKey = key;
    const selectedWorkspace = workspaceId;
    const abort = new AbortController();
    async function request() {
      try {
        const response = await fetchWithAuth(endpoint, {
          signal: abort.signal, cache: 'no-store', headers: { [WORKSPACE_HEADER]: selectedWorkspace },
        });
        const result = await safeParseApiResponse<T>(response);
        if (!abort.signal.aborted) setState({ key: requestKey, result });
      } catch (error) {
        if (!abort.signal.aborted) setState({ key: requestKey, error: error instanceof Error ? error.message : 'Workspace read unavailable.' });
      }
    }
    void request();
    return () => abort.abort();
  }, [url, key, workspaceId, attempt]);

  const noWorkspace = url && !loading && !workspacePending && user && !workspaceId;
  const current = state && state.key === key
    ? state
    : noWorkspace ? { key: '', error: 'Select an active workspace in Settings.' } : undefined;
  return { current, retry: () => { setState(undefined); setAttempt((n) => n + 1); } };
}
