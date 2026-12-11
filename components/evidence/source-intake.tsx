'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input } from '@fluentui/react-components';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';

export function SourceIntake({ workspaceId, candidateId, jobId, enabled }: {
  workspaceId: string; candidateId: number; jobId?: number; enabled: { resume: boolean; repository: boolean };
}) {
  const [state, setState] = useState<{ phase: 'idle' | 'pending' | 'success' | 'error'; message?: string }>({ phase: 'idle' });

  async function submit(event: FormEvent<HTMLFormElement>, source: 'resume' | 'repository') {
    event.preventDefault();
    if (state.phase === 'pending') return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setState({ phase: 'pending' });
    try {
      const response = await fetchWithAuth('/api/v1/evidence-intelligence/fixtures/' + source, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [WORKSPACE_HEADER]: workspaceId },
        body: JSON.stringify({ ...fields, candidateId, jobId }),
      });
      const result = await safeParseApiResponse<{ current?: boolean }>(response);
      if (result.current !== true) throw new Error('Current evidence could not be confirmed.');
      setState({ phase: 'success', message: 'Evidence is indexed. Reload the dossier to see the source.' });
    } catch (error) {
      setState({ phase: 'error', message: error instanceof Error ? error.message : 'Intake could not be confirmed.' });
    }
  }

  return <details>
    <summary>Index a fixture source</summary>
    {enabled.resume && <form onSubmit={(event) => void submit(event, 'resume')}>
      <Field label="Private resume document ID"><Input name="documentId" required maxLength={36} /></Field>
      <Button type="submit" disabled={state.phase === 'pending'}>Extract and index resume</Button>
    </form>}
    {enabled.repository && <form onSubmit={(event) => void submit(event, 'repository')}>
      <Field label="Public repository owner"><Input name="owner" required maxLength={39} /></Field>
      <Field label="Repository name"><Input name="repository" required maxLength={100} /></Field>
      <Field label="Full commit SHA"><Input name="commitSha" required maxLength={40} /></Field>
      <Field label="Source file path"><Input name="path" required maxLength={150} /></Field>
      <Button type="submit" disabled={state.phase === 'pending'}>Collect and index repository excerpt</Button>
    </form>}
    {state.phase === 'pending' && <p role="status">Processing source…</p>}
    {state.message && <p role={state.phase === 'error' ? 'alert' : 'status'}>{state.message}</p>}
  </details>;
}
