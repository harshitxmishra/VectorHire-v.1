'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Button, Field, Input, Select, Spinner, Title2, Title3, makeStyles, tokens } from '@fluentui/react-components';
import { MainLayout } from '@/components/layout/main-layout';
import { ScoreDistributionChart } from '@/components/analytics/ScoreDistributionChart';
import { RecruitmentWriteControls } from './recruitment-write-controls';
import { JobRubricEditor } from '@/components/evidence/job-rubric-editor';
import { useWorkspaceRead } from '@/lib/hooks/use-workspace-read';
import {
  RECRUITMENT_READS, type InterviewSummary, type JobDetail, type JobSummary, type ReadPage,
  type RecruitmentOverview, type TimelineSummary,
} from '@/lib/repositories/recruitment-read-contract';

const useStyles = makeStyles({
  filters: { display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: tokens.spacingHorizontalM },
  list: { display: 'grid', gap: tokens.spacingVerticalM, paddingInlineStart: tokens.spacingHorizontalXL },
  metrics: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: tokens.spacingHorizontalM },
  section: { marginBlockStart: tokens.spacingVerticalL },
  pager: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, alignItems: 'center' },
  description: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

function ReadResult<T>({ url, loading, children, refresh }: { url: string; loading: string; refresh?: boolean; children: (value: T) => ReactNode }) {
  const { current, retry } = useWorkspaceRead<T>(url);
  if (!current) return <Spinner label={loading} />;
  if ('error' in current) return <div role="alert"><p>{current.error}</p><Button onClick={retry}>Retry</Button></div>;
  return <>{refresh && <Button onClick={retry}>Refresh metrics</Button>}{children(current.result)}</>;
}

function Pages<T>({ data, onPage }: { data: ReadPage<T>; onPage: (page: number) => void }) {
  const styles = useStyles();
  if (data.total === 0) return null;
  const totalPages = Math.ceil(data.total / data.limit);
  return <nav className={styles.pager} aria-label="Result pages">
    <Button disabled={data.page === 1} onClick={() => onPage(data.page - 1)}>Previous</Button>
    <span>Page {data.page} of {totalPages}</span>
    <Button disabled={data.page >= Math.min(1000, totalPages)} onClick={() => onPage(data.page + 1)}>Next</Button>
    {data.page === 1000 && totalPages > 1000 && <span>Refine your filters to narrow the results.</span>}
  </nav>;
}

function List<T extends { id: number }>({ data, empty, row, onPage }: {
  data: ReadPage<T>; empty: string; row: (entry: T) => ReactNode; onPage: (page: number) => void;
}) {
  const styles = useStyles();
  return <>
    <p role="status">{data.total} records match</p>
    {data.rows.length ? <ul className={styles.list}>{data.rows.map((entry) => <li key={entry.id}>{row(entry)}</li>)}</ul>
      : <p>{data.total ? 'This page is empty.' : empty}</p>}
    <Pages data={data} onPage={onPage} />
  </>;
}

export function JobsDirectory({ legacyAvailable, scopedAvailable }: { legacyAvailable: boolean; scopedAvailable: boolean }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const styles = useStyles();
  const query = new URLSearchParams({ page: String(page), search });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    setPage(1);
  }
  return <MainLayout>
    <Title2 as="h1">Job descriptions</Title2>
    {scopedAvailable && <RecruitmentWriteControls resource="jobs" />}
    {legacyAvailable && <Link href="?legacy=1">Open legacy fixture workspace</Link>}
    <form className={styles.filters} onSubmit={submit}>
      <Field label="Search job titles"><Input name="search" maxLength={120} /></Field>
      <Button type="submit">Search</Button>
    </form>
    <ReadResult<ReadPage<JobSummary>> url={`${RECRUITMENT_READS}/jobs?${query}`} loading="Loading jobs">
      {(data) => <List data={data} empty="No jobs match this search." onPage={setPage}
        row={(job) => <Link href={`/job-descriptions/${job.id}`}>{job.title}</Link>} />}
    </ReadResult>
  </MainLayout>;
}

export function JobReadView({ id, legacyAvailable, scopedAvailable }: { id: string; legacyAvailable: boolean; scopedAvailable: boolean }) {
  const styles = useStyles();
  return <MainLayout>
    <Link href="/job-descriptions">Back to job descriptions</Link>
    <ReadResult<JobDetail> url={`${RECRUITMENT_READS}/jobs/${encodeURIComponent(id)}`} loading="Loading job">
      {(job) => <>
        <Title2 as="h1">{job.title}</Title2>
        <Link href={`/evidence-workbench?jobId=${job.id}`}>Open job evidence workbench</Link>
        {scopedAvailable && <RecruitmentWriteControls resource="jobs" recordId={job.id} />}
        {legacyAvailable && <Link href="?legacy=1">Open legacy fixture job</Link>}
        <p className={styles.description}>{job.requirements || 'Requirements unavailable.'}</p>
        {job.matchAvailability === 'versioned_results_required' && <p>Match rankings are unavailable pending versioned evaluations.</p>}
        <JobRubricEditor jobId={job.id} />
      </>}
    </ReadResult>
  </MainLayout>;
}

export function InterviewDirectory({ legacyAvailable }: { legacyAvailable: boolean }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ page: String(page) });
  if (status) query.set('status', status);

  return <MainLayout>
    <Title2 as="h1">Interview records</Title2>
    {legacyAvailable && <Link href="?legacy=1">Open legacy fixture workspace</Link>}
    <Field label="Recorded status"><Select value={status} onChange={(_, data) => { setStatus(data.value); setPage(1); }}>
      <option value="">All</option><option value="scheduled">Scheduled</option>
      <option value="completed">Completed</option><option value="cancelled">Cancelled</option>
    </Select></Field>
    <ReadResult<ReadPage<InterviewSummary>> url={`${RECRUITMENT_READS}/interviews?${query}`} loading="Loading interview records">
      {(data) => <List data={data} empty="No interview records match this filter." onPage={setPage} row={(interview) => <>
        <Link href={`/candidates/${interview.candidate_id}`}>Candidate {interview.candidate_id}</Link>
        {' · '}{new Date(interview.scheduled_date).toLocaleString()} · {interview.duration_minutes} min · Recorded as {interview.status}
      </>} />}
    </ReadResult>
  </MainLayout>;
}

const recordedLabels = new Map([
  ['ai_evaluated', 'Evaluation recorded'], ['github_analyzed', 'GitHub analysis recorded'],
  ['jd_matched', 'Historical match recorded'], ['assessment_sent', 'Assessment attempt recorded'],
  ['email_sent', 'Communication attempt recorded'], ['offer_sent', 'Offer activity recorded'],
  ['offer_extended', 'Offer activity recorded'], ['offer_accepted', 'Offer acceptance recorded'],
  ['offer_declined', 'Offer decline recorded'], ['interview_scheduled', 'Interview recorded'],
  ['status_changed', 'Status change recorded'],
]);

export function TimelinePanel({ candidateId }: { candidateId?: number }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ page: String(page) });
  if (candidateId !== undefined) query.set('candidateId', String(candidateId));
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Recorded activity</summary>
    <p>Recorded events do not certify delivery, booking, or evaluation outcomes.</p>
    {open && <ReadResult<ReadPage<TimelineSummary>> url={`${RECRUITMENT_READS}/timeline?${query}`} loading="Loading activity">
      {(data) => <List data={data} empty="No recorded activity." onPage={setPage} row={(event) => <>
        {new Date(event.created_at).toLocaleString()} · {recordedLabels.get(event.event_type) ?? 'Recruitment event recorded'}
        {candidateId === undefined && <> · <Link href={`/candidates/${event.candidate_id}`}>Candidate {event.candidate_id}</Link></>}
      </>} />}
    </ReadResult>}
  </details>;
}

export function RecruitmentOverviewView({ analytics, legacyAvailable }: { analytics: boolean; legacyAvailable: boolean }) {
  const styles = useStyles();
  return <MainLayout>
    <Title2 as="h1">{analytics ? 'Recruitment analytics' : 'Recruitment dashboard'}</Title2>
    {legacyAvailable && <Link href="?legacy=1">Open legacy fixture workspace</Link>}
    <ReadResult<RecruitmentOverview> url={`${RECRUITMENT_READS}/overview`} loading="Loading workspace metrics" refresh>
      {({ candidates, interviews, jobs, colleges }) => <>
        {candidates.total === 0 && <p>No candidates in this workspace.</p>}
        <dl className={styles.metrics}>
          {[
            ['Candidates', candidates.total], ['Shortlisted', candidates.shortlisted],
            ['Awaiting review', candidates.pending], ['At interview stage', candidates.interview_stage],
            ['Hired', candidates.hired], ['Job descriptions', jobs],
            ['Recorded interviews', interviews.total], ['Upcoming recorded interviews', interviews.upcoming],
            ['Scheduled in next 7 days', interviews.next_seven_days], ['Top college', colleges[0]?.college ?? 'Unavailable'],
            ['Validated evaluations', candidates.validated], ['Validated scores at or above 80', candidates.score_at_least_80],
            ['Mean validated evaluation', candidates.average_score === null ? 'Unavailable' : `${candidates.average_score}%`],
            ...(analytics ? [
              ['Validated scores at or above 70', candidates.score_at_least_70],
              ['Hire rate', candidates.total ? `${(candidates.hired * 100 / candidates.total).toFixed(1)}%` : 'Unavailable'],
              ['Mean recorded CGPA', candidates.average_cgpa ?? 'Unavailable'],
              ['At assessment sent stage', candidates.assessment_stage],
              ['At assessment completed stage', candidates.assessment_completed_stage],
              ['At offer extended stage', candidates.offer_stage],
            ] : []),
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {analytics && <>
          <section className={styles.section}>
            <Title3 as="h2">Validated score distribution</Title3>
            {candidates.validated ? <ScoreDistributionChart scoreBuckets={[
              { label: '90–100', count: candidates.score_90 }, { label: '80–89', count: candidates.score_80 },
              { label: '70–79', count: candidates.score_70 }, { label: 'Below 70', count: candidates.score_below_70 },
            ]} /> : <p>No validated evaluations to chart.</p>}
          </section>
          <section className={styles.section}>
            <Title3 as="h2">Top colleges by candidate count</Title3>
            {colleges.length ? <ul className={styles.list}>{colleges.map((college) => <li key={college.college}>
              {college.college} · {college.total} candidates · {college.shortlisted} shortlisted
            </li>)}</ul> : <p>No college data.</p>}
          </section>
        </>}
      </>}
    </ReadResult>
    {!analytics && <TimelinePanel />}
  </MainLayout>;
}
