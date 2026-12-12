'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Field, Input, Spinner, Textarea, Title3, makeStyles, tokens } from '@fluentui/react-components';
import { useAuth } from '@/lib/context/auth-context';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';
import type { EvidenceCriterion, JobEvidenceRubric } from '@/lib/evidence/evaluation';
import { isRubricDraftComplete, nextCriterionKey } from '@/lib/evidence/rubric-draft';

const styles = makeStyles({
  section: { marginBlockStart: tokens.spacingVerticalL, padding: tokens.spacingVerticalL, border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusLarge, display: 'grid', gap: tokens.spacingVerticalM },
  row: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))', gap: tokens.spacingHorizontalM, alignItems: 'start' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, alignItems: 'center' },
});

const freshCriterion = (criteria: EvidenceCriterion[]): EvidenceCriterion => ({
  key: nextCriterionKey(criteria),
  label: '',
  description: '',
  query: '',
});

export function JobRubricEditor({ jobId }: { jobId: number }) {
  const css = styles();
  const { workspaceId } = useAuth();
  const [rubric, setRubric] = useState<JobEvidenceRubric | null>(null);
  const [criteria, setCriteria] = useState<EvidenceCriterion[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stale, setStale] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!workspaceId) { setLoading(false); setError('Select an active workspace to manage this rubric.'); return; }
    setLoading(true); setError(''); setNotice(''); setStale(false);
    try {
      const response = await fetchWithAuth(`/api/v1/evidence-evaluations/jobs/${jobId}/rubric`, { cache: 'no-store', signal, headers: { [WORKSPACE_HEADER]: workspaceId } });
      const data = await safeParseApiResponse<JobEvidenceRubric | null>(response);
      if (signal?.aborted) return;
      setRubric(data);
      setCriteria(data?.criteria ?? []);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Rubric unavailable.');
    }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [jobId, workspaceId]);

  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal);
    return () => abort.abort();
  }, [load]);

  function update(index: number, key: keyof EvidenceCriterion, value: string) {
    setCriteria((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  }

  async function save() {
    if (!workspaceId || !isRubricDraftComplete(criteria)) return;
    setSaving(true); setError(''); setNotice(''); setStale(false);
    try {
      const response = await fetchWithAuth(`/api/v1/evidence-evaluations/jobs/${jobId}/rubric`, {
        method: 'POST', headers: { 'content-type': 'application/json', [WORKSPACE_HEADER]: workspaceId },
        body: JSON.stringify({ criteria: criteria.map(({ key, label, description, query }) => ({ key, label: label.trim(), description: description.trim(), query: query.trim() })) }),
      });
      const saved = await safeParseApiResponse<JobEvidenceRubric>(response);
      setRubric(saved); setCriteria(saved.criteria); setNotice(`Saved rubric version ${saved.version}.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Rubric save was not confirmed.';
      setError(message);
      setStale(/changed|conflict|stale/i.test(message));
    }
    finally { setSaving(false); }
  }

  return <section className={css.section} aria-labelledby="rubric-title">
    <div><Title3 as="h2" id="rubric-title">Competency rubric</Title3>
      <p>Versioned criteria scope evidence retrieval and evaluation for this job. Saving creates a new version.</p>
      {rubric && <p role="status">Current version {rubric.version} · job revision {rubric.jobRevision}</p>}
    </div>
    {loading ? <Spinner label="Loading the current rubric" /> : error && !criteria.length ? <div role="alert"><p>{error}</p><Button onClick={() => void load()}>Retry</Button></div> : <>
      {!criteria.length && <p>No rubric is configured. Add criteria explicitly; none are inferred from the job description.</p>}
      {criteria.map((item, index) => <div className={css.row} key={`${item.key}-${index}`}>
        <Field label={`Criterion ${index + 1} name`}><Input maxLength={100} value={item.label} onChange={(_, data) => update(index, 'label', data.value)} /></Field>
        <Field label="Description"><Textarea maxLength={300} value={item.description} onChange={(_, data) => update(index, 'description', data.value)} /></Field>
        <Field label="Evidence retrieval query"><Input maxLength={160} value={item.query} onChange={(_, data) => update(index, 'query', data.value)} /></Field>
      </div>)}
      <div className={css.actions}>
        <Button disabled={criteria.length >= 12 || loading} onClick={() => setCriteria((current) => [...current, freshCriterion(current)])}>Add criterion</Button>
        <Button disabled={criteria.length <= 1 || loading} onClick={() => setCriteria((current) => current.slice(0, -1))}>Remove last criterion</Button>
        <Button appearance="primary" disabled={saving || loading || !isRubricDraftComplete(criteria)} onClick={() => void save()}>{saving ? 'Saving…' : 'Save new version'}</Button>
      </div>
      {stale && <p role="alert">This rubric or its source revision changed. Reload the current rubric and reconcile your edits before saving again.</p>}
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    </>}
  </section>;
}
