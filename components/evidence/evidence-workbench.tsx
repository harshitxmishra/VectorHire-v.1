'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Field, Input, Select, Spinner, Title2, makeStyles, tokens } from '@fluentui/react-components';
import { MainLayout } from '@/components/layout/main-layout';
import { JobRubricEditor } from '@/components/evidence/job-rubric-editor';
import { SourceIntake } from './source-intake';
import { useAuth } from '@/lib/context/auth-context';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';
import type { CandidateReadPage, CandidateSummary } from '@/lib/repositories/candidate-read-contract';
import { RECRUITMENT_READS, type JobSummary, type ReadPage } from '@/lib/repositories/recruitment-read-contract';
import { retainSelected, selectorUrl } from '@/lib/evidence/workbench-selectors';
import { evidenceFreshness, isEvidenceSearchQueryValid, mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';

type Citation = {
  chunkId: string; versionId: string; sourceId: string; sourceType: string; sourceRef: string;
  revision: string; collectionStatus: 'complete' | 'partial'; locator: string | null;
  observedAt: string; freshUntil: string;
};
type EvidenceLead = { citation: Citation; excerpt: string; retrieval: { score: number | null; lexicalRank: number | null; semanticRank: number | null } };
type DossierResponse = { candidateId: number; jobId: number | null; evidence: EvidenceLead[] };
type EvaluationCitation = { chunkId: string; quote: string };
type ComparisonResponse = {
  jobId: number; rubricId: string; rubricVersion: number; criteria: { key: string; label: string }[];
  candidates: { candidateId: number; reviewStatus: string; evaluationId?: string; competencies: { criterionKey: string; evidenceStatus: string; citations: EvaluationCitation[] }[] }[];
};
type InterviewResponse = { candidateId: number; repository: { citation: Citation; questions: string[] }[]; followUp: string | null };
type SearchResponse = { mode: 'lexical' | 'semantic' | 'hybrid'; model: string | null; candidates: { candidateId: number; evidence: EvidenceLead[] }[] };
type Tab = 'job' | 'dossier' | 'comparison' | 'interview' | 'search';

const useStyles = makeStyles({
  page: { display: 'grid', gap: tokens.spacingVerticalL, paddingBlockEnd: tokens.spacingVerticalXXL },
  header: { display: 'grid', gap: tokens.spacingVerticalS },
  controls: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))', gap: tokens.spacingHorizontalM, padding: tokens.spacingVerticalL, border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusLarge },
  tabs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, paddingBlockEnd: tokens.spacingVerticalS },
  section: { display: 'grid', gap: tokens.spacingVerticalM },
  evidenceList: { display: 'grid', gap: tokens.spacingVerticalM, listStyle: 'none', padding: 0, margin: 0 },
  evidence: { display: 'grid', gap: tokens.spacingVerticalS, padding: tokens.spacingVerticalL, border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusMedium, minWidth: 0 },
  comparisonGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 22rem), 1fr))', gap: tokens.spacingHorizontalM },
  citation: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3, overflowWrap: 'anywhere', fontSize: tokens.fontSizeBase200 },
  excerpt: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 },
  searchForm: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'end', gap: tokens.spacingHorizontalM, '@media (max-width: 480px)': { gridTemplateColumns: '1fr' } },
  checkList: { border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: tokens.borderRadiusMedium, padding: tokens.spacingVerticalM, minWidth: 0 },
});

async function getJson<T>(url: string, workspaceId: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set(WORKSPACE_HEADER, workspaceId);
  const response = await fetchWithAuth(url, { ...init, headers, cache: 'no-store' });
  return safeParseApiResponse<T>(response);
}

function displaySource(citation: Citation) {
  return citation.locator ? `${citation.sourceType} · ${citation.locator}` : citation.sourceType;
}

function isSafeSourceUrl(value: string): boolean {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

function isStale(citation: Citation): boolean {
  return evidenceFreshness(citation.freshUntil) === 'stale';
}

function freshnessLabel(citation: Citation): string {
  const status = evidenceFreshness(citation.freshUntil);
  return status === 'current' ? 'Current' : status === 'stale' ? 'Stale' : 'Freshness unknown';
}

type IntakeOptions = { resume: boolean; repository: boolean };

export function EvidenceWorkbench({ initialJobId, intake }: { initialJobId?: string; intake?: IntakeOptions }) {
  const { user, workspaceId, workspacePending } = useAuth();
  if (workspacePending) return <MainLayout><Spinner label="Loading workspace" /></MainLayout>;
  if (!user || !workspaceId) return <MainLayout><p>Select an active workspace in Settings.</p></MainLayout>;
  return <ScopedWorkbench key={JSON.stringify([user.id, workspaceId, initialJobId])} workspaceId={workspaceId}
    initialJobId={initialJobId} intake={user.role === 'owner' || user.role === 'admin' ? intake : undefined} />;
}

function ScopedWorkbench({ workspaceId, initialJobId, intake }: { workspaceId: string; initialJobId?: string; intake?: IntakeOptions }) {
  const css = useStyles();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [candidates, setCandidates] = useState<CandidateSummary[]>([]);
  const [jobId, setJobId] = useState('');
  const [candidateId, setCandidateId] = useState('');
  const [tab, setTab] = useState<Tab>('job');
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState('');
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [dataWorkspace, setDataWorkspace] = useState<string | null>(null);
  const contextGeneration = useRef(0);
  const viewRequest = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const [dossier, setDossier] = useState<DossierResponse | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState('');
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [comparison, setComparison] = useState<ComparisonResponse | null>(null);
  const [comparisonSources, setComparisonSources] = useState<Record<number, Record<string, Citation>>>({});
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [focus, setFocus] = useState('');
  const [interviewPrep, setInterviewPrep] = useState<InterviewResponse | null>(null);
  const [interviewLoading, setInterviewLoading] = useState(false);
  const [interviewError, setInterviewError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [retrievalMode, setRetrievalMode] = useState<'lexical' | 'hybrid'>('lexical');
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [jobQuery, setJobQuery] = useState('');
  const [candidateQuery, setCandidateQuery] = useState('');
  const [filters, setFilters] = useState({ jobs: '', candidates: '' });
  const selection = useRef<{ job?: JobSummary; candidate?: CandidateSummary; compared: CandidateSummary[] }>({ compared: [] });

  const selectedCandidate = useMemo(() => candidates.find((candidate) => String(candidate.id) === candidateId), [candidates, candidateId]);

  useEffect(() => {
    const abort = new AbortController();
    const init = { signal: abort.signal };
    setDirectoryLoading(true);
    setDirectoryError('');
    const linked = !selection.current.job && initialJobId && /^[1-9][0-9]{0,15}$/.test(initialJobId)
      ? getJson<JobSummary>(RECRUITMENT_READS + '/jobs/' + initialJobId, workspaceId, init).catch(() => undefined)
      : Promise.resolve(undefined);
    Promise.all([
      getJson<ReadPage<JobSummary>>(selectorUrl('jobs', filters.jobs), workspaceId, init),
      getJson<CandidateReadPage>(selectorUrl('candidates', filters.candidates), workspaceId, init),
      linked,
    ]).then(([jobPage, candidatePage, linkedJob]) => {
      if (abort.signal.aborted) return;
      const job = selection.current.job ?? linkedJob ?? (initialJobId ? undefined : jobPage.rows[0]);
      const candidate = selection.current.candidate ?? candidatePage.candidates[0];
      selection.current = { ...selection.current, job, candidate };
      setJobs(retainSelected(jobPage.rows, job ? [job] : []));
      setCandidates(retainSelected(candidatePage.candidates, [...(candidate ? [candidate] : []), ...selection.current.compared]));
      setJobId(job ? String(job.id) : '');
      setCandidateId(candidate ? String(candidate.id) : '');
      setDataWorkspace(workspaceId);
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setDirectoryError(error instanceof Error ? error.message : 'Workspace records are unavailable.');
    }).finally(() => { if (!abort.signal.aborted) setDirectoryLoading(false); });
    return () => abort.abort();
  }, [directoryAttempt, filters, initialJobId, workspaceId]);

  const contextReady = dataWorkspace === workspaceId;

  const beginWorkflowAbort = useCallback(() => {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    return controller.signal;
  }, []);

  useEffect(() => () => activeAbortRef.current?.abort(), []);

  const loadDossier = useCallback(async () => {
    if (!workspaceId || !candidateId) { setDossierError('Choose a candidate in the active workspace.'); return; }
    const generation = contextGeneration.current;
    const request = ++viewRequest.current;
    const signal = beginWorkflowAbort();
    setDossier(null); setDossierLoading(true); setDossierError('');
    const query = jobId ? `?jobId=${encodeURIComponent(jobId)}&limit=30` : '?limit=30';
    try {
      const result = await getJson<DossierResponse>(`/api/v1/evidence-intelligence/candidates/${candidateId}/dossier${query}`, workspaceId, { signal });
      if (!signal.aborted && generation === contextGeneration.current && request === viewRequest.current) setDossier(result);
    } catch (error) { if (!signal.aborted && generation === contextGeneration.current && request === viewRequest.current) setDossierError(error instanceof Error ? error.message : 'Candidate evidence is unavailable.'); }
    finally { if (!signal.aborted && generation === contextGeneration.current && request === viewRequest.current) setDossierLoading(false); }
  }, [beginWorkflowAbort, candidateId, jobId, workspaceId]);

  function toggleCompare(candidate: number) {
    const record = candidates.find((item) => item.id === candidate);
    if (!record) return;
    const selected = selection.current.compared;
    selection.current.compared = selected.some((item) => item.id === candidate)
      ? selected.filter((item) => item.id !== candidate)
      : selected.length < 6 ? [...selected, record] : selected;
    viewRequest.current += 1;
    setComparisonLoading(false); setComparisonError(''); setComparisonSources({});
    setCompareIds((current) => current.includes(candidate) ? current.filter((id) => id !== candidate)
      : current.length < 6 ? [...current, candidate] : current);
    setComparison(null);
  }

  function clearWorkflowResults() {
    activeAbortRef.current?.abort();
    viewRequest.current += 1;
    setDossier(null); setDossierLoading(false); setDossierError(''); setComparison(null); setComparisonSources({}); setComparisonLoading(false); setComparisonError('');
    setInterviewPrep(null); setInterviewLoading(false); setInterviewError(''); setSearchResult(null); setSearchLoading(false); setSearchError('');
  }

  function selectJob(value: string) {
    clearWorkflowResults();
    selection.current.job = jobs.find((item) => String(item.id) === value);
    setJobId(value); setDossier(null); setDossierError(''); setComparison(null); setComparisonSources({});
    setInterviewPrep(null); setInterviewError(''); setSearchResult(null); setSearchError('');
  }

  function searchSelectors(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({ jobs: jobQuery, candidates: candidateQuery });
  }

  function selectCandidate(value: string) {
    clearWorkflowResults();
    selection.current.candidate = candidates.find((item) => String(item.id) === value);
    setCandidateId(value); setDossier(null); setDossierError(''); setComparison(null); setComparisonSources({});
    setInterviewPrep(null); setInterviewError(''); setSearchResult(null); setSearchError('');
  }

  const loadComparison = useCallback(async () => {
    if (!workspaceId || !jobId || compareIds.length < 2 || compareIds.length > 6) {
      setComparisonError('Select two to six candidates and a job.'); return;
    }
    const generation = contextGeneration.current;
    const request = ++viewRequest.current;
    setComparison(null); setComparisonSources({}); setComparisonError(''); setComparisonLoading(true);
    try {
      const base = `/api/v1/evidence-intelligence/candidates/`;
      const result = await getJson<ComparisonResponse>(`/api/v1/evidence-intelligence/jobs/${jobId}/comparison`, workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidateIds: compareIds }),
      });
      if (result.jobId !== Number(jobId) || result.candidates.some((row) => !compareIds.includes(row.candidateId))) throw new Error('Comparison response did not match the selected job and candidates.');
      if (generation !== contextGeneration.current || request !== viewRequest.current) return;
      setComparison(result);
      const sources = await Promise.allSettled(result.candidates.filter((row) => row.reviewStatus === 'approved').map(async (row) => {
        const dossierResult = await getJson<DossierResponse>(`${base}${row.candidateId}/dossier?jobId=${jobId}&limit=30`, workspaceId);
        return [row.candidateId, Object.fromEntries(dossierResult.evidence.map((item) => [item.citation.chunkId, item.citation]))] as const;
      }));
      if (generation === contextGeneration.current && request === viewRequest.current) setComparisonSources(Object.fromEntries(sources.flatMap((item) => item.status === 'fulfilled' ? [item.value] : [])));
    } catch (error) { if (generation === contextGeneration.current && request === viewRequest.current) setComparisonError(error instanceof Error ? error.message : 'Approved comparison is unavailable.'); }
    finally { if (generation === contextGeneration.current && request === viewRequest.current) setComparisonLoading(false); }
  }, [compareIds, jobId, workspaceId]);

  const prepareInterview = useCallback(async () => {
    if (!workspaceId || !candidateId || !focus.trim()) { setInterviewError('Choose a candidate and enter a competency focus.'); return; }
    setInterviewPrep(null); setInterviewLoading(true); setInterviewError('');
    const generation = contextGeneration.current;
    const request = ++viewRequest.current;
    try {
      const result = await getJson<InterviewResponse>(`/api/v1/evidence-intelligence/candidates/${candidateId}/interview-questions`, workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ focus: focus.trim(), ...(jobId ? { jobId: Number(jobId) } : {}) }),
      });
      if (result.candidateId !== Number(candidateId)) throw new Error('Interview response did not match the selected candidate.');
      if (generation === contextGeneration.current && request === viewRequest.current) setInterviewPrep(result);
    } catch (error) { if (generation === contextGeneration.current && request === viewRequest.current) setInterviewError(error instanceof Error ? error.message : 'Repository interview preparation is unavailable.'); }
    finally { if (generation === contextGeneration.current && request === viewRequest.current) setInterviewLoading(false); }
  }, [candidateId, focus, jobId, workspaceId]);

  const searchEvidence = useCallback(async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!workspaceId || !isEvidenceSearchQueryValid(searchQuery)) { setSearchError('Enter a search phrase between 2 and 1,000 characters.'); return; }
    setSearchResult(null); setSearchLoading(true); setSearchError('');
    const generation = contextGeneration.current;
    const request = ++viewRequest.current;
    try {
      const result = await getJson<SearchResponse>('/api/v1/evidence-intelligence/search', workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery.trim(), ...(jobId ? { jobId: Number(jobId) } : {}), mode: retrievalMode, limit: 12,
          ...(retrievalMode === 'hybrid' ? { model: 'minilm-l6-v2-offline-v1' } : {}),
        }),
      });
      if (result.mode !== retrievalMode) throw new Error('Search returned an unexpected retrieval mode.');
      if (generation === contextGeneration.current && request === viewRequest.current) setSearchResult(result);
    } catch (error) { if (generation === contextGeneration.current && request === viewRequest.current) setSearchError(error instanceof Error ? error.message : 'Evidence search is unavailable.'); }
    finally { if (generation === contextGeneration.current && request === viewRequest.current) setSearchLoading(false); }
  }, [jobId, retrievalMode, searchQuery, workspaceId]);

  return <MainLayout>
    <div className={css.page}>
      <header className={css.header}>
        <Title2 as="h1">Evidence workbench</Title2>
        <p>Review workspace-scoped evidence and versioned job criteria. Evidence supports recruiter judgment; it does not make hiring decisions.</p>
      </header>
      <form className={css.controls} aria-label="Recruiter context search" onSubmit={searchSelectors}>
        <Field label="Find jobs"><Input value={jobQuery} maxLength={120} onChange={(_, data) => setJobQuery(data.value)} placeholder="Search job titles" /></Field>
        <Field label="Job"><Select value={jobId} onChange={(_, data) => selectJob(data.value)} disabled={directoryLoading || !jobs.length}>
          {!jobId && <option value="" disabled>Choose a job</option>}
          {jobs.map((job) => <option key={job.id} value={String(job.id)}>{job.title}</option>)}
        </Select></Field>
        <Field label="Find candidates"><Input value={candidateQuery} maxLength={120} onChange={(_, data) => setCandidateQuery(data.value)} placeholder="Search names or records" /></Field>
        <Field label="Candidate"><Select value={candidateId} onChange={(_, data) => selectCandidate(data.value)} disabled={directoryLoading || !candidates.length}>
          {candidates.map((candidate) => <option key={candidate.id} value={String(candidate.id)}>{candidate.full_name}</option>)}
        </Select></Field>
        <Button type="submit" disabled={directoryLoading}>Search records</Button>
      </form>
      {directoryLoading && <Spinner label="Loading jobs and candidates" />}
      {directoryError && <div role="alert">{directoryError} <Button onClick={() => setDirectoryAttempt((attempt) => attempt + 1)}>Retry workspace data</Button></div>}
      {contextReady && (!jobs.length || !candidates.length) && <p role="status">No matching jobs or candidates. Try a different search.</p>}
      <div className={css.tabs} role="tablist" aria-label="Recruiter workflows">
        {([['job', 'Job rubric'], ['dossier', 'Candidate dossier'], ['comparison', 'Compare'], ['interview', 'Interview prep'], ['search', 'Evidence search']] as [Tab, string][]).map(([id, label]) =>
          <Button key={id} role="tab" aria-selected={tab === id} appearance={tab === id ? 'primary' : 'subtle'} onClick={() => { clearWorkflowResults(); setTab(id); }}>{label}</Button>)}
      </div>
      {!contextReady && !directoryError && <Spinner label="Loading recruiter workbench" />}
      {contextReady && tab === 'job' && jobId && <JobRubricEditor jobId={Number(jobId)} />}
      {contextReady && tab === 'job' && !jobId && <p role="status">{initialJobId ? 'The linked job is unavailable. Choose a job from your workspace.' : 'Choose a job to view its rubric.'}</p>}
      {contextReady && tab === 'dossier' && <section className={css.section} role="tabpanel" aria-labelledby="dossier-title">
        {candidateId && intake && (intake.resume || intake.repository) && <SourceIntake key={`${jobId}:${candidateId}`}
          workspaceId={workspaceId} candidateId={Number(candidateId)} jobId={jobId ? Number(jobId) : undefined}
          enabled={intake} onIndexed={() => void loadDossier()} />}
        <Title2 as="h2" id="dossier-title">Candidate evidence dossier</Title2>
        <p>{selectedCandidate ? `${selectedCandidate.full_name} · ${jobId ? jobs.find((job) => String(job.id) === jobId)?.title ?? 'Selected job' : 'All linked jobs'}` : 'Select a candidate.'}</p>
        <div><Button appearance="primary" disabled={dossierLoading || !workspaceId || !candidateId} onClick={() => void loadDossier()}>{dossierLoading ? 'Loading evidence…' : dossier ? 'Refresh evidence' : 'Load evidence'}</Button></div>
        {dossierLoading && <Spinner label="Retrieving current evidence" />}
        {dossierError && <p role="alert">{dossierError} <Button onClick={() => void loadDossier()}>Retry</Button></p>}
        {dossier && dossier.evidence.length === 0 && <p role="status">No current evidence was returned. It may be missing, expired, revoked or filtered out; the service does not specify which.</p>}
        {dossier?.evidence.length ? <>
          {dossier.evidence.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Partial evidence: at least one source collection was incomplete. Review the source details before relying on these excerpts.</p>}
          {dossier.evidence.some((item) => isStale(item.citation)) && <p role="alert">Stale evidence was returned. Do not rely on stale excerpts; refresh or request a new collection through an authorized workflow.</p>}
          <ul className={css.evidenceList}>{dossier.evidence.map((item) => <li className={css.evidence} key={item.citation.chunkId}>
            <strong>{displaySource(item.citation)}{item.citation.collectionStatus === 'partial' ? ' · partial collection' : ''}{isStale(item.citation) ? ' · stale' : ''}</strong>
            <p className={css.excerpt}>{item.excerpt}</p>
            <div className={css.citation}>
              <span>Revision {item.citation.revision}</span><span>{freshnessLabel(item.citation)}</span><span>Observed {new Date(item.citation.observedAt).toLocaleString()}</span>
              <span>Fresh until {new Date(item.citation.freshUntil).toLocaleString()}</span>
              {item.citation.locator && <span>{item.citation.locator}</span>}
              {isSafeSourceUrl(item.citation.sourceRef) ? <a href={item.citation.sourceRef} target="_blank" rel="noreferrer">Open cited source</a> : <span>Source reference: {item.citation.sourceRef}</span>}
            </div>
          </li>)}</ul>
        </> : null}
      </section>}
      {contextReady && tab === 'comparison' && <section className={css.section} aria-labelledby="comparison-title">
        <Title2 as="h2" id="comparison-title">Evidence-backed comparison</Title2>
        <p>Only current approved evaluations under the selected job rubric are compared. Excerpts are not a hiring recommendation.</p>
        {!jobs.length || !candidates.length ? <p role="status">A job and candidates are required.</p> : <>
          <fieldset className={css.checkList}><legend>Select up to six candidates (choose at least two)</legend>
            <ul className={css.evidenceList}>{candidates.map((candidate) => <li key={candidate.id}>
              <label><input type="checkbox" checked={compareIds.includes(candidate.id)} onChange={() => toggleCompare(candidate.id)} disabled={!compareIds.includes(candidate.id) && compareIds.length >= 6} /> {candidate.full_name}</label>
            </li>)}</ul>
          </fieldset>
          <div><Button appearance="primary" disabled={comparisonLoading || compareIds.length < 2 || !jobId} onClick={() => void loadComparison()}>{comparisonLoading ? 'Loading approved evaluations…' : comparison ? 'Refresh comparison' : 'Compare approved evaluations'}</Button></div>
        </>}
        {comparisonLoading && <Spinner label="Checking current approved evaluations" />}
        {comparisonError && <p role="alert">{comparisonError} <Button onClick={() => void loadComparison()}>Retry</Button></p>}
        {comparison && <>
          <p role="status">Rubric version {comparison.rubricVersion}. Candidates without a current approved evaluation remain unavailable.</p>
          <div className={css.comparisonGrid}>{comparison.candidates.map((row) => <article className={css.evidence} key={row.candidateId}>
            <h3>{candidates.find((candidate) => candidate.id === row.candidateId)?.full_name ?? `Candidate ${row.candidateId}`}</h3>
            <p>{row.reviewStatus === 'approved' ? 'Approved evaluation' : `Unavailable for comparison · ${row.reviewStatus}`}</p>
            {mayShowComparisonEvidence(row.reviewStatus) && row.competencies.map((competency) => <section key={competency.criterionKey}>
              <strong>{comparison.criteria.find((criterion) => criterion.key === competency.criterionKey)?.label ?? competency.criterionKey}</strong>
              <p>{competency.evidenceStatus === 'evidence_found' ? 'Evidence available' : 'Evidence unavailable'}</p>
              {competency.citations.map((citation, index) => {
                const source = comparisonSources[row.candidateId]?.[citation.chunkId];
                return <blockquote key={`${citation.chunkId}-${index}`}>
                  <p>“{citation.quote}”</p>
                  {source ? <small>{displaySource(source)} · revision {source.revision} · {source.collectionStatus === 'partial' ? 'partial source' : 'complete source'} · {freshnessLabel(source)} · observed {new Date(source.observedAt).toLocaleString()} · fresh until {new Date(source.freshUntil).toLocaleString()} {isSafeSourceUrl(source.sourceRef) && <>· <a href={source.sourceRef} target="_blank" rel="noreferrer">Open cited source</a></>}</small>
                    : <small>Source details could not be loaded in this view. The approved evaluation remains identified by its stored citation reference.</small>}
                </blockquote>;
              })}
            </section>)}
          </article>)}</div>
        </>}
      </section>}
      {contextReady && tab === 'interview' && <section className={css.section} aria-labelledby="interview-title">
        <Title2 as="h2" id="interview-title">Repository-grounded interview preparation</Title2>
        <p>Prompts are derived from authorized, commit-pinned repository excerpts. They are discussion starters, not candidate findings.</p>
        <Field label="Competency or topic"><Input value={focus} maxLength={320} onChange={(_, data) => { viewRequest.current += 1; setInterviewLoading(false); setInterviewError(''); setFocus(data.value); setInterviewPrep(null); }} placeholder="e.g. database transaction handling" /></Field>
        <div><Button appearance="primary" disabled={interviewLoading || !candidateId || focus.trim().length < 2} onClick={() => void prepareInterview()}>{interviewLoading ? 'Checking repository evidence…' : interviewPrep ? 'Refresh preparation' : 'Prepare interview prompts'}</Button></div>
        {interviewLoading && <Spinner label="Looking for current pinned repository evidence" />}
        {interviewError && <p role="alert">{interviewError} <Button onClick={() => void prepareInterview()}>Retry</Button></p>}
        {interviewPrep?.repository.length === 0 && <p role="status">{interviewPrep.followUp ?? 'No verified repository excerpt supports this topic. No repository-specific question was generated.'}</p>}
        {interviewPrep?.repository.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Partial repository collection: confirm the missing context before using these prompts.</p>}
        {interviewPrep?.repository.some((item) => isStale(item.citation)) && <p role="alert">A cited repository snapshot is stale. Do not rely on prompts grounded in it until evidence is refreshed.</p>}
        {interviewPrep?.repository.map((entry, index) => <article className={css.evidence} key={`${entry.citation.chunkId}-${index}`}>
          <h3>Repository excerpt {index + 1}</h3>
          <div className={css.citation}><span>{entry.citation.locator ?? 'Code location unavailable'}</span><span>Commit {entry.citation.revision}</span><span>{entry.citation.collectionStatus} collection</span><span>{freshnessLabel(entry.citation)}</span><span>Observed {new Date(entry.citation.observedAt).toLocaleString()}</span><span>Fresh until {new Date(entry.citation.freshUntil).toLocaleString()}</span>
            {isSafeSourceUrl(entry.citation.sourceRef) && <a href={entry.citation.sourceRef} target="_blank" rel="noreferrer">Open pinned source</a>}
          </div>
          <ol>{entry.questions.map((question) => <li key={question}>{question}</li>)}</ol>
        </article>)}
      </section>}
      {contextReady && tab === 'search' && <section className={css.section} aria-labelledby="search-title">
        <Title2 as="h2" id="search-title">Search candidate evidence</Title2>
        <p>Describe the experience or work evidence you want to find. Results match indexed text within this workspace and the selected job.</p>
        <Field label="Retrieval mode">
          <Select value={retrievalMode} onChange={(_, data) => {
            clearWorkflowResults();
            setRetrievalMode(data.value === 'hybrid' ? 'hybrid' : 'lexical');
          }}>
            <option value="lexical">Text matching</option>
            <option value="hybrid">Text and semantic matching (requires local embeddings)</option>
          </Select>
        </Field>
        <form className={css.searchForm} onSubmit={(event) => void searchEvidence(event)}>
          <Field label="Search phrase"><Input value={searchQuery} maxLength={1000} onChange={(_, data) => { viewRequest.current += 1; setSearchLoading(false); setSearchError(''); setSearchQuery(data.value); setSearchResult(null); }} placeholder="e.g. experience designing secure transaction systems" /></Field>
          <Button type="submit" appearance="primary" disabled={searchLoading || !isEvidenceSearchQueryValid(searchQuery)}>{searchLoading ? 'Searching…' : searchResult ? 'Search again' : 'Search evidence'}</Button>
        </form>
        {searchLoading && <Spinner label="Searching current workspace evidence" />}
        {searchError && <p role="alert">{searchError} <Button onClick={() => void searchEvidence()}>Retry</Button></p>}
        {searchResult && searchResult.candidates.length === 0 && <p role="status">No current evidence matched this query. Evidence could be absent, expired or revoked; this is not evidence that candidates lack the competency.</p>}
        {searchResult?.candidates.map((group) => <section className={css.section} key={group.candidateId}>
          <h3>{candidates.find((candidate) => candidate.id === group.candidateId)?.full_name ?? `Candidate ${group.candidateId}`}</h3>
          {group.evidence.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Some source collection is partial for this candidate.</p>}
          {group.evidence.some((item) => isStale(item.citation)) && <p role="alert">Stale evidence appeared in these results. Do not rely on the affected excerpts.</p>}
          <ul className={css.evidenceList}>{group.evidence.map((item) => <li className={css.evidence} key={item.citation.chunkId}>
            <strong>{displaySource(item.citation)}{item.citation.collectionStatus === 'partial' ? ' · partial' : ''}{isStale(item.citation) ? ' · stale' : ''}</strong>
            {searchResult.mode === 'hybrid' && <span>{item.retrieval.semanticRank === null ? 'Text match only' : 'Semantic match'}</span>}
            <p className={css.excerpt}>{item.excerpt}</p>
            <div className={css.citation}><span>Revision {item.citation.revision}</span><span>{freshnessLabel(item.citation)}</span><span>Observed {new Date(item.citation.observedAt).toLocaleString()}</span>
              {isSafeSourceUrl(item.citation.sourceRef) ? <a href={item.citation.sourceRef} target="_blank" rel="noreferrer">Open cited source</a> : <span>Source reference: {item.citation.sourceRef}</span>}
            </div>
          </li>)}</ul>
        </section>)}
      </section>}
    </div>
  </MainLayout>;
}
