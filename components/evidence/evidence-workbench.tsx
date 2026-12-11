'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Field, Input, Select, Spinner, Title2, makeStyles, tokens } from '@fluentui/react-components';
import { MainLayout } from '@/components/layout/main-layout';
import { JobRubricEditor } from '@/components/evidence/job-rubric-editor';
import { useAuth } from '@/lib/context/auth-context';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { WORKSPACE_HEADER } from '@/lib/workspaces/access';
import type { CandidateReadPage, CandidateSummary } from '@/lib/repositories/candidate-read-contract';
import type { JobSummary, ReadPage } from '@/lib/repositories/recruitment-read-contract';
import { isEvidenceSearchQueryValid, mayShowComparisonEvidence } from '@/lib/evidence/recruiter-view';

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
  textInput: { boxSizing: 'border-box', width: '100%', minWidth: 0, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, border: `1px solid ${tokens.colorNeutralStroke1}`, borderRadius: tokens.borderRadiusMedium, backgroundColor: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1, font: 'inherit' },
  searchForm: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'end', gap: tokens.spacingHorizontalM, '@media (max-width: 480px)': { gridTemplateColumns: '1fr' } },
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

export function EvidenceWorkbench() {
  const css = useStyles();
  const { workspaceId } = useAuth();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [candidates, setCandidates] = useState<CandidateSummary[]>([]);
  const [jobId, setJobId] = useState('');
  const [candidateId, setCandidateId] = useState('');
  const [tab, setTab] = useState<Tab>('job');
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState('');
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
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const selectedCandidate = useMemo(() => candidates.find((candidate) => String(candidate.id) === candidateId), [candidates, candidateId]);

  useEffect(() => {
    if (!workspaceId) { setDirectoryLoading(false); setDirectoryError('Select an active workspace to view recruiter intelligence.'); return; }
    const abort = new AbortController();
    setDirectoryLoading(true); setDirectoryError('');
    Promise.all([
      getJson<ReadPage<JobSummary>>('/api/v1/recruitment-reads/jobs?page=1&limit=100', workspaceId, { signal: abort.signal }),
      getJson<CandidateReadPage>('/api/v1/candidate-directory?page=1&limit=100&sortBy=full_name&sortOrder=asc', workspaceId, { signal: abort.signal }),
    ]).then(([jobPage, candidatePage]) => {
      if (abort.signal.aborted) return;
      setJobs(jobPage.rows); setCandidates(candidatePage.candidates);
      setJobId((current) => current || String(jobPage.rows[0]?.id ?? ''));
      setCandidateId((current) => current || String(candidatePage.candidates[0]?.id ?? ''));
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setDirectoryError(error instanceof Error ? error.message : 'Workspace records are unavailable.');
    }).finally(() => { if (!abort.signal.aborted) setDirectoryLoading(false); });
    return () => abort.abort();
  }, [workspaceId]);

  const loadDossier = useCallback(async () => {
    if (!workspaceId || !candidateId) { setDossierError('Choose a candidate in the active workspace.'); return; }
    setDossier(null); setDossierLoading(true); setDossierError('');
    const query = jobId ? `?jobId=${encodeURIComponent(jobId)}&limit=30` : '?limit=30';
    try {
      const result = await getJson<DossierResponse>(`/api/v1/evidence-intelligence/candidates/${candidateId}/dossier${query}`, workspaceId);
      setDossier(result);
    } catch (error) { setDossierError(error instanceof Error ? error.message : 'Candidate evidence is unavailable.'); }
    finally { setDossierLoading(false); }
  }, [candidateId, jobId, workspaceId]);

  function toggleCompare(candidate: number) {
    setCompareIds((current) => current.includes(candidate) ? current.filter((id) => id !== candidate)
      : current.length < 6 ? [...current, candidate] : current);
    setComparison(null);
  }

  const loadComparison = useCallback(async () => {
    if (!workspaceId || !jobId || compareIds.length < 2 || compareIds.length > 6) {
      setComparisonError('Select two to six candidates and a job.'); return;
    }
    setComparison(null); setComparisonSources({}); setComparisonError(''); setComparisonLoading(true);
    try {
      const base = `/api/v1/evidence-intelligence/candidates/`;
      const result = await getJson<ComparisonResponse>(`/api/v1/evidence-intelligence/jobs/${jobId}/comparison`, workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidateIds: compareIds }),
      });
      if (result.jobId !== Number(jobId) || result.candidates.some((row) => !compareIds.includes(row.candidateId))) throw new Error('Comparison response did not match the selected job and candidates.');
      setComparison(result);
      const sources = await Promise.allSettled(result.candidates.filter((row) => row.reviewStatus === 'approved').map(async (row) => {
        const dossierResult = await getJson<DossierResponse>(`${base}${row.candidateId}/dossier?jobId=${jobId}&limit=30`, workspaceId);
        return [row.candidateId, Object.fromEntries(dossierResult.evidence.map((item) => [item.citation.chunkId, item.citation]))] as const;
      }));
      setComparisonSources(Object.fromEntries(sources.flatMap((item) => item.status === 'fulfilled' ? [item.value] : [])));
    } catch (error) { setComparisonError(error instanceof Error ? error.message : 'Approved comparison is unavailable.'); }
    finally { setComparisonLoading(false); }
  }, [compareIds, jobId, workspaceId]);

  const prepareInterview = useCallback(async () => {
    if (!workspaceId || !candidateId || !focus.trim()) { setInterviewError('Choose a candidate and enter a competency focus.'); return; }
    setInterviewPrep(null); setInterviewLoading(true); setInterviewError('');
    try {
      const result = await getJson<InterviewResponse>(`/api/v1/evidence-intelligence/candidates/${candidateId}/interview-questions`, workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ focus: focus.trim(), ...(jobId ? { jobId: Number(jobId) } : {}) }),
      });
      if (result.candidateId !== Number(candidateId)) throw new Error('Interview response did not match the selected candidate.');
      setInterviewPrep(result);
    } catch (error) { setInterviewError(error instanceof Error ? error.message : 'Repository interview preparation is unavailable.'); }
    finally { setInterviewLoading(false); }
  }, [candidateId, focus, jobId, workspaceId]);

  const searchEvidence = useCallback(async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!workspaceId || !isEvidenceSearchQueryValid(searchQuery)) { setSearchError('Enter a search phrase between 2 and 1,000 characters.'); return; }
    setSearchResult(null); setSearchLoading(true); setSearchError('');
    try {
      const result = await getJson<SearchResponse>('/api/v1/evidence-intelligence/search', workspaceId, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: searchQuery.trim(), ...(jobId ? { jobId: Number(jobId) } : {}), mode: 'lexical', limit: 12 }),
      });
      if (result.mode !== 'lexical') throw new Error('Search returned an unexpected retrieval mode.');
      setSearchResult(result);
    } catch (error) { setSearchError(error instanceof Error ? error.message : 'Evidence search is unavailable.'); }
    finally { setSearchLoading(false); }
  }, [jobId, searchQuery, workspaceId]);

  return <MainLayout>
    <main className={css.page}>
      <header className={css.header}>
        <Title2 as="h1">Evidence workbench</Title2>
        <p>Review workspace-scoped evidence and versioned job criteria. Evidence supports recruiter judgment; it does not make hiring decisions.</p>
      </header>
      <section className={css.controls} aria-label="Recruiter context">
        <Field label="Job"><Select value={jobId} onChange={(_, data) => { setJobId(data.value); setDossier(null); }} disabled={directoryLoading || !jobs.length}>
          {jobs.map((job) => <option key={job.id} value={String(job.id)}>{job.title}</option>)}
        </Select></Field>
        <Field label="Candidate"><Select value={candidateId} onChange={(_, data) => { setCandidateId(data.value); setDossier(null); }} disabled={directoryLoading || !candidates.length}>
          {candidates.map((candidate) => <option key={candidate.id} value={String(candidate.id)}>{candidate.full_name}</option>)}
        </Select></Field>
      </section>
      {directoryLoading && <Spinner label="Loading jobs and candidates" />}
      {directoryError && <p role="alert">{directoryError} <Button onClick={() => window.location.reload()}>Reload</Button></p>}
      {!directoryLoading && !directoryError && (!jobs.length || !candidates.length) && <p role="status">Add a workspace job and candidate to begin. No example intelligence is shown here.</p>}
      <nav className={css.tabs} aria-label="Recruiter workflows" role="tablist">
        {([['job', 'Job rubric'], ['dossier', 'Candidate dossier'], ['comparison', 'Compare'], ['interview', 'Interview prep'], ['search', 'Evidence search']] as [Tab, string][]).map(([id, label]) =>
          <Button key={id} role="tab" aria-selected={tab === id} appearance={tab === id ? 'primary' : 'subtle'} onClick={() => setTab(id)}>{label}</Button>)}
      </nav>
      {tab === 'job' && jobId && <JobRubricEditor jobId={Number(jobId)} />}
      {tab === 'dossier' && <section className={css.section} aria-labelledby="dossier-title">
        <Title2 as="h2" id="dossier-title">Candidate evidence dossier</Title2>
        <p>{selectedCandidate ? `${selectedCandidate.full_name} · ${jobId ? jobs.find((job) => String(job.id) === jobId)?.title ?? 'Selected job' : 'All linked jobs'}` : 'Select a candidate.'}</p>
        <div><Button appearance="primary" disabled={dossierLoading || !workspaceId || !candidateId} onClick={() => void loadDossier()}>{dossierLoading ? 'Loading evidence…' : dossier ? 'Refresh evidence' : 'Load evidence'}</Button></div>
        {dossierLoading && <Spinner label="Retrieving current evidence" />}
        {dossierError && <p role="alert">{dossierError} <Button onClick={() => void loadDossier()}>Retry</Button></p>}
        {dossier && dossier.evidence.length === 0 && <p role="status">No current evidence is available for this selection. Missing or expired evidence is not inferred.</p>}
        {dossier?.evidence.length ? <>
          {dossier.evidence.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Partial evidence: at least one source collection was incomplete. Review the source details before relying on these excerpts.</p>}
          <ul className={css.evidenceList}>{dossier.evidence.map((item) => <li className={css.evidence} key={item.citation.chunkId}>
            <strong>{displaySource(item.citation)}{item.citation.collectionStatus === 'partial' ? ' · partial collection' : ''}</strong>
            <p className={css.excerpt}>{item.excerpt}</p>
            <div className={css.citation}>
              <span>Revision {item.citation.revision}</span><span>Observed {new Date(item.citation.observedAt).toLocaleString()}</span>
              <span>Fresh until {new Date(item.citation.freshUntil).toLocaleString()}</span>
              {item.citation.locator && <span>{item.citation.locator}</span>}
              {isSafeSourceUrl(item.citation.sourceRef) ? <a href={item.citation.sourceRef} target="_blank" rel="noreferrer">Open cited source</a> : <span>Source reference: {item.citation.sourceRef}</span>}
            </div>
          </li>)}</ul>
        </> : null}
      </section>}
      {tab === 'comparison' && <section className={css.section} aria-labelledby="comparison-title">
        <Title2 as="h2" id="comparison-title">Evidence-backed comparison</Title2>
        <p>Only current approved evaluations under the selected job rubric are compared. Excerpts are not a hiring recommendation.</p>
        {!jobs.length || !candidates.length ? <p role="status">A job and candidates are required.</p> : <>
          <fieldset><legend>Select up to six candidates (choose at least two)</legend>
            <ul className={css.evidenceList}>{candidates.slice(0, 100).map((candidate) => <li key={candidate.id}>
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
                  {source ? <small>{displaySource(source)} · revision {source.revision} · {source.collectionStatus === 'partial' ? 'partial source' : 'complete source'}</small>
                    : <small>Source details could not be loaded. Citation remains unverified in this view.</small>}
                </blockquote>;
              })}
            </section>)}
          </article>)}</div>
        </>}
      </section>}
      {tab === 'interview' && <section className={css.section} aria-labelledby="interview-title">
        <Title2 as="h2" id="interview-title">Repository-grounded interview preparation</Title2>
        <p>Prompts are derived from authorized, commit-pinned repository excerpts. They are discussion starters, not candidate findings.</p>
        <Field label="Competency or topic"><input className={css.textInput} value={focus} maxLength={320} onChange={(event) => { setFocus(event.target.value); setInterviewPrep(null); }} placeholder="e.g. database transaction handling" /></Field>
        <div><Button appearance="primary" disabled={interviewLoading || !candidateId || focus.trim().length < 2} onClick={() => void prepareInterview()}>{interviewLoading ? 'Checking repository evidence…' : interviewPrep ? 'Refresh preparation' : 'Prepare interview prompts'}</Button></div>
        {interviewLoading && <Spinner label="Looking for current pinned repository evidence" />}
        {interviewError && <p role="alert">{interviewError} <Button onClick={() => void prepareInterview()}>Retry</Button></p>}
        {interviewPrep?.repository.length === 0 && <p role="status">{interviewPrep.followUp ?? 'No verified repository excerpt supports this topic. No repository-specific question was generated.'}</p>}
        {interviewPrep?.repository.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Partial repository collection: confirm the missing context before using these prompts.</p>}
        {interviewPrep?.repository.map((entry, index) => <article className={css.evidence} key={`${entry.citation.chunkId}-${index}`}>
          <h3>Repository excerpt {index + 1}</h3>
          <div className={css.citation}><span>{entry.citation.locator ?? 'Code location unavailable'}</span><span>Commit {entry.citation.revision}</span><span>{entry.citation.collectionStatus} collection</span>
            {isSafeSourceUrl(entry.citation.sourceRef) && <a href={entry.citation.sourceRef} target="_blank" rel="noreferrer">Open pinned source</a>}
          </div>
          <ol>{entry.questions.map((question) => <li key={question}>{question}</li>)}</ol>
        </article>)}
      </section>}
      {tab === 'search' && <section className={css.section} aria-labelledby="search-title">
        <Title2 as="h2" id="search-title">Search candidate evidence</Title2>
        <p>Describe the experience or work evidence you want to find. Results match indexed text within this workspace and the selected job.</p>
        <p>Retrieval mode: lexical. Semantic query interpretation is not configured in this UI.</p>
        <form className={css.searchForm} onSubmit={(event) => void searchEvidence(event)}>
          <Field label="Search phrase"><Input value={searchQuery} maxLength={1000} onChange={(_, data) => { setSearchQuery(data.value); setSearchResult(null); }} placeholder="e.g. experience designing secure transaction systems" /></Field>
          <Button type="submit" appearance="primary" disabled={searchLoading || !isEvidenceSearchQueryValid(searchQuery)}>{searchLoading ? 'Searching…' : searchResult ? 'Search again' : 'Search evidence'}</Button>
        </form>
        {searchLoading && <Spinner label="Searching current workspace evidence" />}
        {searchError && <p role="alert">{searchError} <Button onClick={() => void searchEvidence()}>Retry</Button></p>}
        {searchResult && searchResult.candidates.length === 0 && <p role="status">No current evidence matched this query. This is not evidence that candidates lack the competency.</p>}
        {searchResult?.candidates.map((group) => <section className={css.section} key={group.candidateId}>
          <h3>{candidates.find((candidate) => candidate.id === group.candidateId)?.full_name ?? `Candidate ${group.candidateId}`}</h3>
          {group.evidence.some((item) => item.citation.collectionStatus === 'partial') && <p role="status">Some source collection is partial for this candidate.</p>}
          <ul className={css.evidenceList}>{group.evidence.map((item) => <li className={css.evidence} key={item.citation.chunkId}>
            <strong>{displaySource(item.citation)}{item.citation.collectionStatus === 'partial' ? ' · partial' : ''}</strong>
            <p className={css.excerpt}>{item.excerpt}</p>
            <div className={css.citation}><span>Revision {item.citation.revision}</span><span>Observed {new Date(item.citation.observedAt).toLocaleString()}</span>
              {isSafeSourceUrl(item.citation.sourceRef) ? <a href={item.citation.sourceRef} target="_blank" rel="noreferrer">Open cited source</a> : <span>Source reference: {item.citation.sourceRef}</span>}
            </div>
          </li>)}</ul>
        </section>)}
      </section>}
    </main>
  </MainLayout>;
}
