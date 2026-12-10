'use client';

import { useEffect, useState } from 'react';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';

type ReadState<T> = { url: string; result: T } | { url: string; error: string };

export function useWorkspaceRead<T>(url: string | null) {
  const [state, setState] = useState<ReadState<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (url === null) return;
    const endpoint = url;
    const abort = new AbortController();
    async function request() {
      try {
        const response = await fetchWithAuth(endpoint, { signal: abort.signal, cache: 'no-store' });
        const result = await safeParseApiResponse<T>(response);
        if (!abort.signal.aborted) setState({ url: endpoint, result });
      } catch (error) {
        if (!abort.signal.aborted) setState({ url: endpoint, error: error instanceof Error ? error.message : 'Candidate read unavailable.' });
      }
    }
    void request();
    return () => abort.abort();
  }, [url, attempt]);
  return { current: state?.url === url ? state : undefined, retry: () => { setState(undefined); setAttempt((n) => n + 1); } };
}
