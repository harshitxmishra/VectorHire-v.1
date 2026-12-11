'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Input, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import Papa from 'papaparse';
import { useAuth } from '@/lib/context/auth-context';
import { useWorkspaceCommand } from '@/lib/hooks/use-workspace-command';
import { useWorkspaceRead } from '@/lib/hooks/use-workspace-read';

const JOBS = '/api/v1/async-jobs';
const JOB_STATES = new Set(['queued', 'leased', 'succeeded', 'failed', 'cancelled']);
const CSV_FIELDS = new Set(['full_name', 'email', 'college', 'branch', 'github', 'cgpa', 'test_code', 'test_la']);
const NUMERIC_FIELDS = new Set(['cgpa', 'test_code', 'test_la']);

interface DatasetJob {
  id: string;
  state: 'queued' | 'leased' | 'succeeded' | 'failed' | 'cancelled';
  attempt: number;
  result: { datasetId: number; totalCandidates: number } | null;
}

const useStyles = makeStyles({
  form: { display: 'grid', maxWidth: '34rem', gap: tokens.spacingVerticalM, marginBlock: tokens.spacingVerticalM },
});

function jobResult(value: unknown): DatasetJob | null {
  if (!value || typeof value !== 'object') return null;
  const job = value as DatasetJob;
  if (!validJobId(job.id) || !JOB_STATES.has(job.state) || !Number.isInteger(job.attempt)) return null;
  if (job.state !== 'succeeded') return job;
  return job.result && Number.isSafeInteger(job.result.datasetId) && job.result.datasetId > 0
    && Number.isSafeInteger(job.result.totalCandidates) && job.result.totalCandidates > 0 ? job : null;
}

function validJobId(value: string) {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

function parseDatasetRows(text: string) {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: 'greedy' });
  const fields = parsed.meta.fields ?? [];
  if (parsed.errors.length > 0 || !fields.includes('full_name') || !fields.includes('email') || fields.some((key) => !CSV_FIELDS.has(key))) {
    throw new Error('Use the supported CSV column names and a consistent number of fields per row.');
  }
  if (parsed.data.length === 0 || parsed.data.length > 500) throw new Error('The CSV must contain 1–500 candidate rows.');
  return parsed.data.map((row, index) => {
    if (!row.full_name?.trim() || !row.email?.trim()) throw new Error(`Row ${index + 1} needs a name and email.`);
    const fields: Record<string, string | number> = {};
    for (const [column, raw] of Object.entries(row)) {
      const value = raw.trim();
      if (!value) continue;
      if (NUMERIC_FIELDS.has(column)) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric < 0 || numeric > (column === 'cgpa' ? 10 : 100)) {
          throw new Error(`Row ${index + 1} has an invalid numeric value.`);
        }
        fields[column] = numeric;
      } else fields[column] = value;
    }
    return fields;
  });
}

function JobStatus({ lookupUrl, workspaceId, onNew }: { lookupUrl: string; workspaceId: string; onNew?: () => void }) {
  const { current, retry: reload } = useWorkspaceRead<DatasetJob>(lookupUrl);
  const cancel = useWorkspaceCommand(workspaceId, jobResult);
  const job = cancel.state.outcome === 'confirmed' ? cancel.state.result
    : current && 'result' in current ? jobResult(current.result) : null;
  if (!current && !job) return <Spinner label="Loading import status" />;
  if (!job) return <div role="alert"><p>{current && 'error' in current ? current.error : 'Import status unavailable.'}</p>
    <Button onClick={reload}>Retry status lookup</Button></div>;
  const texts = {
    queued: 'Queued for processing.',
    leased: 'Processing.',
    succeeded: job.result ? `Imported ${job.result.totalCandidates} candidates into dataset ${job.result.datasetId}.` : 'Import result unavailable.',
    cancelled: 'Import cancelled.',
    failed: 'Import failed. No candidate rows from this import were committed.',
  };
  return <div>
    <p role="status">{texts[job.state]}</p>
    <p>Import ID <code>{job.id}</code></p>
    <Button onClick={reload}>Refresh status</Button>{' '}
    {job.state === 'queued' && cancel.state.outcome !== 'unknown' && <Button disabled={cancel.state.outcome === 'pending'}
      onClick={() => void cancel.execute({ endpoint: `${JOBS}/${job.id}/cancel`, method: 'POST', body: {} })}>Cancel queued import</Button>}
    {onNew && (job.state === 'succeeded' || job.state === 'failed' || job.state === 'cancelled') && <Button onClick={onNew}>Start another import</Button>}
    {(cancel.state.outcome === 'unknown' || cancel.state.outcome === 'failed') && <p role="alert">
      {cancel.state.outcome === 'unknown' ? 'Cancellation is unconfirmed. Refresh status before taking further action.' : cancel.state.message}
    </p>}
  </div>;
}

function DatasetImport({ workspaceId, subject, generation, onNew }: { workspaceId: string; subject: string; generation: number; onNew: () => void }) {
  const styles = useStyles();
  const command = useWorkspaceCommand(workspaceId, jobResult);
  const [validation, setValidation] = useState<string>();
  const [reading, setReading] = useState(false);
  const [lookup, setLookup] = useState<string>();
  const storageKey = `vectorhire:dataset-submission:${subject}:${workspaceId}`;
  const [submission, setSubmission] = useState<string>();
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored && validJobId(stored)) setSubmission(stored);
    } catch {
      // An unavailable browser store does not prevent a confirmed request.
    }
  }, [storageKey, generation]);
  function startAnother() {
    try { sessionStorage.removeItem(storageKey); } catch { /* browser storage may be disabled */ }
    onNew();
  }
  const { state } = command;
  const active = state.outcome === 'confirmed' ? `${JOBS}/${state.result.id}`
    : lookup ? `${JOBS}/${lookup}`
      : submission ? `${JOBS}/by-request/${submission}` : undefined;
  const disabled = reading || state.outcome === 'pending' || state.outcome === 'unknown';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const data = new FormData(event.currentTarget);
    const file = data.get('csv');
    const datasetName = String(data.get('dataset') ?? '').trim();
    setValidation(undefined);
    if (!(file instanceof File) || !file.size || file.size > 512 * 1024 || !datasetName) {
      setValidation('Enter a dataset name and choose a CSV file under 512 KiB.');
      return;
    }
    setReading(true);
    try {
      const rows = parseDatasetRows(await file.text());
      const idempotencyKey = submission ?? crypto.randomUUID();
      setSubmission(idempotencyKey);
      try { sessionStorage.setItem(storageKey, idempotencyKey); } catch { /* browser storage may be disabled */ }
      await command.execute({
        endpoint: `${JOBS}/dataset-import`, method: 'POST',
        body: { idempotencyKey, input: { datasetName, rows } },
      });
    } catch (error) {
      setValidation(error instanceof Error ? error.message : 'The CSV could not be read.');
    } finally {
      setReading(false);
    }
  }

  return <details>
    <summary>Import a candidate dataset</summary>
    {state.outcome !== 'confirmed' && <form className={styles.form} onSubmit={submit}>
      <Field label="Dataset name" required><Input name="dataset" required maxLength={160} disabled={disabled} /></Field>
      <Field label="Candidate CSV" required hint="Required columns: full_name, email. Optional: college, branch, github, cgpa, test_code, test_la.">
        <input name="csv" type="file" accept=".csv,text/csv" required disabled={disabled} />
      </Field>
      <Button type="submit" disabled={disabled}>Queue import</Button>
    </form>}
    {validation && <p role="alert">{validation}</p>}
    {(reading || state.outcome === 'pending') && <Spinner label="Submitting the import" />}
    {(state.outcome === 'unknown' || state.outcome === 'failed') && <div role="alert"><p>{state.message}</p>
      {state.outcome === 'unknown' && <Button onClick={command.retry}>Retry same import request</Button>}
    </div>}
    {state.outcome !== 'confirmed' && <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      const id = String(new FormData(event.currentTarget).get('job') ?? '').trim();
      if (validJobId(id)) { setLookup(id); setValidation(undefined); }
      else setValidation('Enter a valid import ID.');
    }}>
      <Field label="Existing import ID"><Input name="job" required maxLength={36} /></Field>
      <Button type="submit">Check import status</Button>
    </form>}
    {active && <JobStatus key={active} lookupUrl={active} workspaceId={workspaceId} onNew={submission ? startAnother : undefined} />}
  </details>;
}

export function DatasetImportControls() {
  const { user, workspaceId, workspacePending } = useAuth();
  const [generation, setGeneration] = useState(0);
  if (workspacePending || !workspaceId || !user || !['admin', 'owner'].includes(user.role)) return null;
  return <DatasetImport key={`${user.id}/${workspaceId}/${generation}`} workspaceId={workspaceId} subject={user.id} generation={generation} onNew={() => setGeneration((current) => current + 1)} />;
}
