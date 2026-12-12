'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Spinner } from '@fluentui/react-components';
import { useAuth } from '@/lib/context/auth-context';
import { useWorkspaceRead } from '@/lib/hooks/use-workspace-read';
import { fetchWithAuth } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';
import { SENSITIVE_READS, type DatasetSummaryPage, type DocumentSummaryPage } from '@/lib/repositories/sensitive-read-contract';

function ExportCandidates({ workspaceId }: { workspaceId: string }) {
  const [after, setAfter] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const requestLock = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, [workspaceId]);

  async function download() {
    if (requestLock.current) return;
    requestLock.current = true;
    setPending(true);
    setError(false);
    try {
      const response = await fetchWithAuth(`${SENSITIVE_READS}/candidate-export?after=${after}&limit=250`, {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId }, cache: 'no-store',
      });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/csv')) throw new Error('Export unavailable');
      const file = await response.blob();
      if (!active.current) return;
      const next = response.headers.get('X-Next-After');
      const nextId = next === null ? null : Number(next);
      if (nextId !== null && (!Number.isSafeInteger(nextId) || nextId <= after)) throw new Error('Invalid export cursor');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'candidates.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setHasMore(nextId !== null);
      setAfter(nextId ?? 0);
    } catch {
      setError(true);
    } finally {
      requestLock.current = false;
      setPending(false);
    }
  }

  return <div>
    <Button onClick={download} disabled={pending}>{pending ? 'Preparing CSV…' : hasMore ? 'Download next CSV batch' : 'Export candidates CSV'}</Button>
    {hasMore && <Button onClick={() => { setHasMore(false); setAfter(0); }} disabled={pending}>Restart export</Button>}
    {error && <p role="alert">The CSV batch could not be confirmed. Retry this batch.</p>}
  </div>;
}

function DatasetRows() {
  const [before, setBefore] = useState<number | null>(null);
  const { current, retry } = useWorkspaceRead<DatasetSummaryPage>(`${SENSITIVE_READS}/datasets${before ? `?before=${before}` : ''}`);
  if (!current) return <Spinner label="Loading datasets" />;
  if ('error' in current) return <div role="alert"><p>{current.error}</p><Button onClick={retry}>Retry</Button></div>;
  const { rows, nextBefore } = current.result;
  return <>
    {rows.length === 0 ? <p>No datasets in this view.</p> : <ul>
      {rows.map((dataset) => <li key={dataset.id}>{dataset.dataset_name} · {dataset.total_candidates} recorded candidates
        {dataset.archived_at ? ' · Archived' : ''}</li>)}
    </ul>}
    {before !== null && <Button onClick={() => setBefore(null)}>First page</Button>}{' '}
    {nextBefore !== null && <Button onClick={() => setBefore(nextBefore)}>Next page</Button>}
  </>;
}

export function CandidateDirectorySensitiveReads() {
  const { user, workspaceId, workspacePending } = useAuth();
  const [showDatasets, setShowDatasets] = useState(false);
  if (!user || !workspaceId || workspacePending) return null;
  return <>
    {['owner', 'admin'].includes(user.role) && <ExportCandidates key={workspaceId} workspaceId={workspaceId} />}
    <details onToggle={(event) => setShowDatasets(event.currentTarget.open)}>
      <summary>Workspace datasets</summary>
      {showDatasets && <DatasetRows key={workspaceId} />}
    </details>
  </>;
}

function DocumentRows({ candidateId, workspaceId, canManage }: { candidateId: number; workspaceId: string; canManage: boolean }) {
  const [before, setBefore] = useState<string | null>(null);
  const [failure, setFailure] = useState(false);
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [uploadError, setUploadError] = useState(false);
  const [processingJobId, setProcessingJobId] = useState<string>();
  const [processingState, setProcessingState] = useState<string>();
  const [download, setDownload] = useState<{ url: string; expiresAt: number }>();
  const base = `${SENSITIVE_READS}/candidates/${candidateId}/documents`;
  const { current, retry } = useWorkspaceRead<DocumentSummaryPage>(`${base}${before ? `?before=${before}` : ''}`);

  useEffect(() => {
    if (!processingJobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetchWithAuth(`/api/v1/async-jobs/${processingJobId}`, {
          headers: { [WORKSPACE_HEADER]: workspaceId }, cache: 'no-store',
        });
        if (!response.ok) throw new Error();
        const job = await response.json();
        if (!active || job.id !== processingJobId) return;
        setProcessingState(job.state);
        if (['queued', 'leased', 'dispatching'].includes(job.state)) timer = setTimeout(() => { void poll(); }, 2000);
      } catch {
        if (active) setProcessingState('status_unavailable');
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [processingJobId, workspaceId]);

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true); setUploadError(false); setNotice('');
    try {
      const form = new FormData(); form.set('file', file);
      const response = await fetchWithAuth(`${base}/resume`, {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId }, body: form, cache: 'no-store',
      });
      if (!response.ok) throw new Error('Upload unavailable');
      const document = await response.json();
      if (document.state !== 'available' || typeof document.id !== 'string') throw new Error('Upload unavailable');
      const idempotencyKey = crypto.randomUUID();
      const queued = await fetchWithAuth('/api/v1/evidence-intelligence/ingestion-jobs/resume', {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId, 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey, candidateId, documentId: document.id }), cache: 'no-store',
      });
      if (!queued.ok) throw new Error('Processing unavailable');
      const job = await queued.json();
      if (typeof job.id !== 'string' || job.kind !== 'evidence_ingestion') throw new Error('Processing unavailable');
      setProcessingJobId(job.id); setProcessingState(job.state);
      setNotice('Resume uploaded. Evidence processing is queued.'); retry();
    } catch { setUploadError(true); }
    finally { setUploading(false); }
  }

  async function revoke(id: string) {
    setPending(true); setFailure(false);
    try {
      const response = await fetchWithAuth(`${base}/${id}/revoke`, {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId }, cache: 'no-store',
      });
      if (!response.ok) throw new Error();
      setNotice('Document access revoked. Private cleanup is queued.'); retry();
    } catch { setFailure(true); }
    finally { setPending(false); }
  }

  async function collectRepository(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setUploadError(false); setNotice(''); setUploading(true);
    const form = new FormData(event.currentTarget);
    const firstLine = Number(form.get('firstLine'));
    try {
      const response = await fetchWithAuth('/api/v1/evidence-intelligence/ingestion-jobs/repository', {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId, 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: globalThis.crypto.randomUUID(), candidateId,
          owner: form.get('owner'), repository: form.get('repository'), commitSha: form.get('commitSha'),
          path: form.get('path'), firstLine }), cache: 'no-store',
      });
      if (!response.ok) throw new Error();
      const job = await response.json();
      if (typeof job.id !== 'string' || job.kind !== 'evidence_ingestion') throw new Error();
      setProcessingJobId(job.id); setProcessingState(job.state);
      setNotice('Pinned public repository excerpt queued for evidence processing.');
    } catch { setUploadError(true); }
    finally { setUploading(false); }
  }

  async function prepare(id: string) {
    setFailure(false);
    setPending(true);
    setDownload(undefined);
    try {
      const response = await fetchWithAuth(`${base}/${id}/link`, {
        method: 'POST', headers: { [WORKSPACE_HEADER]: workspaceId }, cache: 'no-store',
      });
      if (!response.ok) throw new Error('Link unavailable');
      const link = await response.json();
      const url = new URL(link.url);
      if (!['http:', 'https:'].includes(url.protocol) || !Number.isInteger(link.expiresIn) || link.expiresIn < 1 || link.expiresIn > 60) {
        throw new Error('Link unavailable');
      }
      setDownload({ url: url.href, expiresAt: Date.now() + link.expiresIn * 1000 });
    } catch {
      setFailure(true);
    } finally {
      setPending(false);
    }
  }

  if (!current) return <Spinner label="Loading private documents" />;
  if ('error' in current) return <div role="alert"><p>{current.error}</p><Button onClick={retry}>Retry</Button></div>;
  const { rows, nextBefore } = current.result;
  return <>
    {canManage && <label>Upload resume PDF (max 5 MiB){' '}
      <input type="file" accept="application/pdf,.pdf" disabled={uploading} onChange={(event) => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
    </label>}
    {canManage && <form onSubmit={(event) => void collectRepository(event)}>
      <fieldset disabled={uploading}>
        <legend>Collect a pinned public repository excerpt</legend>
        <label>Owner <input name="owner" required maxLength={39} pattern="[A-Za-z0-9][A-Za-z0-9-]{0,38}" /></label>{' '}
        <label>Repository <input name="repository" required maxLength={100} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{0,99}" /></label>{' '}
        <label>Commit SHA <input name="commitSha" required minLength={40} maxLength={64} pattern="[A-Fa-f0-9]{40}([A-Fa-f0-9]{24})?" /></label>{' '}
        <label>File path <input name="path" required maxLength={150} /></label>{' '}
        <label>First line <input name="firstLine" type="number" min={1} max={100000} defaultValue={1} required /></label>{' '}
        <Button type="submit">Queue repository collection</Button>
      </fieldset>
    </form>}
    {uploading && <p role="status">Uploading and registering private resume…</p>}
    {notice && <p role="status">{notice}</p>}
    {processingJobId && <p role="status">Evidence processing: {processingState ?? 'checking status'}</p>}
    {uploadError && <p role="alert">Upload or processing could not be confirmed. Check the document list before retrying.</p>}
    {rows.length === 0 ? <p>No verified documents are registered.</p> : <ul>
      {rows.map((row) => <li key={row.id}>
        {row.kind === 'resume' ? 'Resume' : 'Supporting document'} · {new Date(row.created_at).toLocaleDateString()}{' '}
        <Button disabled={pending} onClick={() => void prepare(row.id)}>Prepare download</Button>
        {canManage && <Button disabled={pending} onClick={() => void revoke(row.id)}>Revoke and clean up</Button>}
      </li>)}
    </ul>}
    {failure && <p role="alert">The document link could not be confirmed.</p>}
    {download && <p><a href={download.url} referrerPolicy="no-referrer" rel="noreferrer" onClick={(event) => {
      if (Date.now() >= download.expiresAt) { event.preventDefault(); setDownload(undefined); setFailure(true); }
    }}>Download private document</a></p>}
    {before && <Button onClick={() => setBefore(null)}>First page</Button>}{' '}
    {nextBefore && <Button onClick={() => setBefore(nextBefore)}>Next page</Button>}
  </>;
}

export function CandidatePrivateDocuments({ candidateId }: { candidateId: number }) {
  const { user, workspaceId, workspacePending } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user || !workspaceId || workspacePending || !['owner', 'admin', 'recruiter'].includes(user.role)) return null;
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Private documents</summary>
    {open && <DocumentRows key={`${workspaceId}/${candidateId}`} candidateId={candidateId} workspaceId={workspaceId} canManage={['owner', 'admin'].includes(user.role)} />}
  </details>;
}
