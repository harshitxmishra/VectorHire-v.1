'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input, makeStyles, tokens } from '@fluentui/react-components';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';

const useStyles = makeStyles({
  details: {
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingVerticalM,
  },
  form: {
    display: 'grid',
    gap: tokens.spacingVerticalS,
    marginBlockStart: tokens.spacingVerticalM,
  },
});

export function SourceIntake({ workspaceId, candidateId, jobId, enabled, onIndexed }: {
  workspaceId: string;
  candidateId: number;
  jobId?: number;
  enabled: { resume: boolean; repository: boolean };
  onIndexed?: () => void;
}) {
  const css = useStyles();
  const [state, setState] = useState<{ phase: 'idle' | 'pending' | 'success' | 'error'; message?: string }>({ phase: 'idle' });

  async function submit(event: FormEvent<HTMLFormElement>, source: 'resume' | 'repository') {
    event.preventDefault();
    if (state.phase === 'pending') return;
    const form = event.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    const payload: Record<string, unknown> = { candidateId, ...(jobId ? { jobId } : {}) };
    if (source === 'resume') {
      payload.documentId = String(raw.documentId ?? '').trim().toLowerCase();
    } else {
      payload.owner = String(raw.owner ?? '').trim();
      payload.repository = String(raw.repository ?? '').trim();
      payload.commitSha = String(raw.commitSha ?? '').trim().toLowerCase();
      payload.path = String(raw.path ?? '').trim();
    }
    setState({ phase: 'pending' });
    try {
      const response = await fetchWithAuth('/api/v1/evidence-intelligence/fixtures/' + source, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [WORKSPACE_HEADER]: workspaceId },
        body: JSON.stringify(payload),
      });
      const result = await safeParseApiResponse<{ current?: boolean }>(response);
      if (result.current !== true) throw new Error('Current evidence could not be confirmed.');
      form.reset();
      setState({ phase: 'success', message: 'Evidence is indexed. Refreshing dossier…' });
      onIndexed?.();
    } catch (error) {
      setState({ phase: 'error', message: error instanceof Error ? error.message : 'Intake could not be confirmed.' });
    }
  }

  return <details className={css.details}>
    <summary>Index a fixture source</summary>
    {enabled.resume && <form className={css.form} onSubmit={(event) => void submit(event, 'resume')}>
      <Field label="Private resume document ID"><Input name="documentId" required maxLength={36} placeholder="UUID" /></Field>
      <div><Button type="submit" disabled={state.phase === 'pending'}>Extract and index resume</Button></div>
    </form>}
    {enabled.repository && <form className={css.form} onSubmit={(event) => void submit(event, 'repository')}>
      <Field label="Public repository owner"><Input name="owner" required maxLength={39} placeholder="e.g. octocat" /></Field>
      <Field label="Repository name"><Input name="repository" required maxLength={100} placeholder="e.g. Hello-World" /></Field>
      <Field label="Full commit SHA (40 hex chars)">
        <Input name="commitSha" required minLength={40} maxLength={40} pattern="[0-9a-fA-F]{40}" placeholder="40-character commit SHA" />
      </Field>
      <Field label="Source file path"><Input name="path" required maxLength={150} placeholder="e.g. src/index.ts" /></Field>
      <div><Button type="submit" disabled={state.phase === 'pending'}>Collect and index repository excerpt</Button></div>
    </form>}
    {state.phase === 'pending' && <p role="status">Processing source…</p>}
    {state.message && <p role={state.phase === 'error' ? 'alert' : 'status'}>{state.message}</p>}
  </details>;
}
