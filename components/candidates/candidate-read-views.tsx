'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Input, Select, Spinner, Title2, makeStyles, tokens } from '@fluentui/react-components';
import { MainLayout } from '@/components/layout/main-layout';
import { fetchWithAuth, safeParseApiResponse } from '@/lib/utils/api-client';
import { CANDIDATE_READ_ENDPOINT, type CandidateDetail, type CandidateReadPage } from '@/lib/repositories/candidate-read-contract';

const useStyles = makeStyles({
  filters: { display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: tokens.spacingHorizontalM },
  table: { overflowX: 'auto' },
  pager: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalM },
});

type ReadState<T> = { url: string; result: T } | { url: string; error: string };

function useCandidateRead<T>(url: string) {
  const [state, setState] = useState<ReadState<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    async function request() {
      try {
        const response = await fetchWithAuth(url, { signal: abort.signal, cache: 'no-store' });
        const result = await safeParseApiResponse<T>(response);
        if (!abort.signal.aborted) setState({ url, result });
      } catch (error) {
        if (!abort.signal.aborted) setState({ url, error: error instanceof Error ? error.message : 'Candidate read unavailable.' });
      }
    }
    void request();
    return () => abort.abort();
  }, [url, attempt]);
  return { current: state?.url === url ? state : undefined, retry: () => { setState(undefined); setAttempt((n) => n + 1); } };
}

function ReadFailure({ message, retry }: { message: string; retry: () => void }) {
  return <div role="alert"><p>{message}</p><Button onClick={retry}>Retry</Button></div>;
}

export function CandidateDirectory({ query, legacyAvailable }: { query: string; legacyAvailable: boolean }) {
  const styles = useStyles();
  const router = useRouter();
  const params = new URLSearchParams(query);
  const { current, retry } = useCandidateRead<CandidateReadPage>(`${CANDIDATE_READ_ENDPOINT}?${query}`);
  const result = current && 'result' in current ? current.result : undefined;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    const limit = params.get('limit');
    if (limit) next.set('limit', limit);
    router.push(`/candidates?${next}`);
  }

  function goTo(page: number) {
    const next = new URLSearchParams(query);
    next.set('page', String(page));
    router.push(`/candidates?${next}`);
  }

  return <MainLayout>
    <Title2 as="h1">Candidates</Title2>
    {legacyAvailable && <Link href="/candidates?legacy=1">Open legacy fixture workspace</Link>}
    <form key={query} className={styles.filters} onSubmit={apply}>
      <Field label="Search"><Input name="search" defaultValue={params.get('search') ?? ''} maxLength={120} /></Field>
      <Field label="Status"><Input name="status" defaultValue={params.get('status') ?? ''} maxLength={64} /></Field>
      <Field label="College"><Input name="college" defaultValue={params.get('college') ?? ''} maxLength={160} /></Field>
      <Field label="Minimum validated score"><Input name="minScore" type="number" min={0} max={100} defaultValue={params.get('minScore') ?? ''} /></Field>
      <Field label="Maximum validated score"><Input name="maxScore" type="number" min={0} max={100} defaultValue={params.get('maxScore') ?? ''} /></Field>
      <Field label="Sort by"><Select name="sortBy" defaultValue={params.get('sortBy') ?? 'created_at'}>
        <option value="created_at">Date added</option><option value="full_name">Name</option>
        <option value="ai_score">Validated score</option><option value="test_code">Recorded coding score</option><option value="id">Candidate ID</option>
      </Select></Field>
      <Field label="Sort direction"><Select name="sortOrder" defaultValue={params.get('sortOrder') ?? 'desc'}>
        <option value="desc">Descending</option><option value="asc">Ascending</option>
      </Select></Field>
      <Button type="submit" appearance="primary">Apply filters</Button><Link href="/candidates">Clear filters</Link>
    </form>
    {!current && <Spinner label="Loading candidates" />}
    {current && 'error' in current && <ReadFailure message={current.error} retry={retry} />}
    {result && <>
      <p role="status">{result.total} candidates match</p>
      {result.candidates.length === 0 ? <p>{result.total === 0 ? 'No candidates match these filters.' : 'This page is empty.'}</p> :
        <div className={styles.table}><table aria-label="Candidates">
          <thead><tr><th scope="col">Name</th><th scope="col">College</th><th scope="col">Status</th><th scope="col">Validated score</th></tr></thead>
          <tbody>{result.candidates.map((candidate) => <tr key={candidate.id}>
            <td><Link href={`/candidates/${candidate.id}`}>{candidate.full_name}</Link></td>
            <td>{candidate.college || 'Unavailable'}</td><td>{candidate.status}</td><td>{candidate.ai_score ?? 'Unavailable'}</td>
          </tr>)}</tbody>
        </table></div>}
      <nav className={styles.pager} aria-label="Candidate pages">
        <Button disabled={result.page <= 1} onClick={() => goTo(result.page - 1)}>Previous</Button>
        <Button disabled={result.page >= result.totalPages || result.page >= 1000} onClick={() => goTo(result.page + 1)}>Next</Button>
        {result.totalPages > 0 && <span>Page {result.page} of {result.totalPages}</span>}
        {result.page >= 1000 && result.totalPages > 1000 && <span>Narrow your filters to see further results.</span>}
      </nav>
    </>}
  </MainLayout>;
}

export function CandidateDetailView({ id, legacyAvailable }: { id: string; legacyAvailable: boolean }) {
  const { current, retry } = useCandidateRead<CandidateDetail>(`${CANDIDATE_READ_ENDPOINT}/${encodeURIComponent(id)}`);
  const candidate = current && 'result' in current ? current.result : undefined;
  return <MainLayout>
    <Link href="/candidates">Back to candidates</Link>
    {!current && <Spinner label="Loading candidate" />}
    {current && 'error' in current && <ReadFailure message={current.error} retry={retry} />}
    {candidate && <>
      <Title2 as="h1">{candidate.full_name}</Title2>
      {legacyAvailable && <Link href={`/candidates/${candidate.id}?legacy=1`}>Open legacy fixture dossier</Link>}
      <dl>{[
        ['Email', candidate.email], ['College', candidate.college], ['Branch', candidate.branch],
        ['Status', candidate.status], ['CGPA', candidate.cgpa], ['Validated score', candidate.ai_score],
        ['Recorded coding score', candidate.test_code], ['Recorded assessment score', candidate.test_la],
        ['GitHub', candidate.github], ['Resume processing status', candidate.parsing_status],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Unavailable'}</dd></div>)}</dl>
    </>}
  </MainLayout>;
}
