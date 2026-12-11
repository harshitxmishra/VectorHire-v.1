'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Select, Textarea, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import Link from 'next/link';
import { useAuth } from '@/lib/context/auth-context';
import { useWorkspaceRead } from '@/lib/hooks/use-workspace-read';
import { useWorkspaceCommand } from '@/lib/hooks/use-workspace-command';

const BASE = '/api/v1/recruitment-writes';
const EDITOR_ROLES = new Set(['owner', 'admin', 'recruiter']);
type Resource = 'jobs' | 'candidates';
type EditorRecord = {
  id: number;
  record_version: number;
  full_name?: string;
  email?: string;
  college?: string | null;
  branch?: string | null;
  cgpa?: number | null;
  github?: string | null;
  status?: string;
  title?: string;
  requirements?: string;
};

const useStyles = makeStyles({
  form: { display: 'grid', gap: tokens.spacingVerticalM, maxWidth: '38rem', marginBlock: tokens.spacingVerticalM },
  actions: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, alignItems: 'end' },
});

const candidateFields = [
  { key: 'full_name', label: 'Full name', type: 'text', required: true, length: 160 },
  { key: 'email', label: 'Email', type: 'email', required: true, length: 254 },
  { key: 'college', label: 'College', type: 'text', required: false, length: 160 },
  { key: 'branch', label: 'Branch', type: 'text', required: false, length: 160 },
  { key: 'github', label: 'GitHub profile', type: 'url', required: false, length: 240 },
] as const;

function mutationRecord(raw: unknown): EditorRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as EditorRecord;
  return Number.isSafeInteger(record.id) && record.id > 0
    && Number.isSafeInteger(record.record_version) && record.record_version > 0 ? record : null;
}

function Editor({ resource, workspaceId, record, canArchive, onChange }: {
  resource: Resource; workspaceId: string; record?: EditorRecord; canArchive: boolean; onChange?: () => void;
}) {
  const styles = useStyles();
  const { state, execute, retry } = useWorkspaceCommand(workspaceId, mutationRecord);
  const saved = state.outcome === 'confirmed' ? state.result : undefined;
  const version = saved?.record_version ?? record?.record_version;
  const id = saved?.id ?? record?.id;
  const disabled = state.outcome === 'pending' || state.outcome === 'unknown';
  const [mode, setMode] = useState<'editor' | 'archive'>('editor');
  const isJob = resource === 'jobs';
  const item = isJob ? 'job' : 'candidate';
  const endpoint = id === undefined ? `${BASE}/${resource}` : `${BASE}/${resource}/${id}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const entries = isJob ? [['title', text('title')], ['requirements', text('requirements')]]
      : candidateFields.map(({ key }) => [key, text(key)]);
    const changes: Record<string, string | number | null> = {};
    for (const [name, value] of entries) if (value || record) changes[name] = value || null;
    const cgpa = text('cgpa');
    if (!isJob && (cgpa || record)) changes.cgpa = cgpa ? Number(cgpa) : null;
    const requestId = crypto.randomUUID();
    void execute({
      endpoint, method: id === undefined ? 'POST' : 'PATCH',
      body: id === undefined ? { requestId, [item]: changes } : { requestId, expectedVersion: version, changes },
    });
  }

  function updateStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const status = String(form.get('status') ?? '');
    void execute({
      endpoint: `${endpoint}/status`, method: 'POST',
      body: { requestId: crypto.randomUUID(), expectedVersion: version, status },
    });
  }

  function archive() {
    void execute({
      endpoint: `${endpoint}/archive`, method: 'POST',
      body: { requestId: crypto.randomUUID(), expectedVersion: version },
    });
  }

  return <>
    {!saved && mode === 'editor' && <>
      <form className={styles.form} onSubmit={submit}>
        {isJob ? <>
          <Field label="Job title" required><Input name="title" defaultValue={record?.title} required maxLength={160} disabled={disabled} /></Field>
          <Field label="Requirements" required><Textarea name="requirements" defaultValue={record?.requirements} required maxLength={12000} disabled={disabled} /></Field>
        </> : <>
          {candidateFields.map(({ key, label, type, required, length }) => <Field key={key} label={label} required={required}>
            <Input name={key} type={type} maxLength={length} defaultValue={record?.[key] ?? ''} required={required} disabled={disabled} />
          </Field>)}
          <Field label="CGPA"><Input name="cgpa" type="number" min={0} max={10} step={0.01}
            defaultValue={record?.cgpa == null ? '' : String(record.cgpa)} disabled={disabled} /></Field>
        </>}
        <div className={styles.actions}>
          <Button type="submit" appearance="primary" disabled={disabled}>{record ? 'Save changes' : `Create ${item}`}</Button>
          {record && canArchive && <Button type="button" disabled={disabled} onClick={() => setMode('archive')}>Archive {item}</Button>}
        </div>
      </form>
      {!isJob && record && <form className={styles.actions} onSubmit={updateStatus}>
        <Field label="Manual candidate status" required>
          <Select name="status" defaultValue="" required disabled={disabled}>
            <option value="" disabled>Choose status</option>
            {['Applied', 'Reviewing', 'Shortlisted', 'Rejected'].map((status) => <option key={status}>{status}</option>)}
          </Select>
        </Field>
        <Button type="submit" disabled={disabled}>Update status</Button>
      </form>}
    </>}
    {!saved && mode === 'archive' && <div className={styles.form}>
      <p>Archive this {item} from active recruiting. Its historical record will be retained.</p>
      <div className={styles.actions}>
        <Button appearance="primary" disabled={disabled} onClick={archive}>Confirm archive</Button>
        <Button disabled={disabled} onClick={() => setMode('editor')}>Back to editing</Button>
      </div>
    </div>}
    {state.outcome === 'pending' && <Spinner label="Waiting for database confirmation" />}
    {(state.outcome === 'unknown' || state.outcome === 'failed') && <div role="alert">
      <p>{state.message}</p>
      {state.outcome === 'unknown' ? <Button onClick={retry}>Retry same request</Button>
        : record && <Button onClick={onChange}>Reload record</Button>}
    </div>}
    {saved && <p role="status">
      {mode === 'archive' ? 'Archive confirmed.' : 'Saved.'}{' '}
      {record && mode === 'editor' ? <Button onClick={onChange}>Reload for another change</Button>
        : <Link href={mode === 'archive' ? (isJob ? '/job-descriptions' : '/candidates')
          : `${isJob ? '/job-descriptions' : '/candidates'}/${saved.id}`}>{mode === 'archive' ? 'Back to directory' : `Open ${item}`}</Link>}
    </p>}
  </>;
}

function ScopedEditor({ resource, recordId, workspaceId, canArchive }: {
  resource: Resource; recordId?: number; workspaceId: string; canArchive: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const url = expanded && recordId !== undefined ? `${BASE}/${resource}/${recordId}` : null;
  const { current, retry } = useWorkspaceRead<EditorRecord>(url);
  const record = current && 'result' in current ? mutationRecord(current.result) : null;
  const item = resource === 'jobs' ? 'job' : 'candidate';
  return <details onToggle={(event) => { if (event.currentTarget.open) setExpanded(true); }}>
    <summary>{recordId === undefined ? `Add ${item}` : `Edit ${item}`}</summary>
    {expanded && (recordId === undefined ? <Editor resource={resource} workspaceId={workspaceId} canArchive={canArchive} />
      : current ? (record ? <Editor resource={resource} workspaceId={workspaceId} record={record} canArchive={canArchive} onChange={retry} />
        : <div role="alert"><p>{'error' in current ? current.error : 'Record unavailable for editing.'}</p><Button onClick={retry}>Retry</Button></div>)
        : <Spinner label="Loading record for editing" />)}
  </details>;
}

export function RecruitmentWriteControls({ resource, recordId }: { resource: Resource; recordId?: number }) {
  const { workspaceId, workspacePending, user } = useAuth();
  if (!workspaceId || workspacePending || !user || !EDITOR_ROLES.has(user.role)) return null;
  return <ScopedEditor key={`${user.id}/${workspaceId}/${recordId ?? 'new'}`}
    resource={resource} recordId={recordId} workspaceId={workspaceId} canArchive={user.role !== 'recruiter'} />;
}
