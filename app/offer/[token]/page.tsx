'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  makeStyles,
  tokens,
  shorthands,
  Button,
  Badge,
  Spinner,
  Field,
  Textarea,
} from '@fluentui/react-components';
import {
  CheckmarkCircle24Filled,
  DismissCircle24Filled,
  ArrowDownload24Regular,
  Briefcase20Regular,
  Calendar20Regular,
  Money20Regular,
  Clock20Regular,
} from '@fluentui/react-icons';
import type { OfferCapabilityDetails } from '@/lib/repositories/sensitive-read-contract';

const useStyles = makeStyles({
  container: {
    minHeight: '100vh',
    backgroundColor: tokens.colorNeutralBackground3,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: tokens.spacingVerticalXXL,
  },
  card: {
    width: '100%',
    maxWidth: '720px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow16,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    ...shorthands.overflow('hidden'),
  },
  header: {
    backgroundColor: '#0f172a',
    color: '#ffffff',
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  brand: {
    fontSize: tokens.fontSizeBase500,
    fontWeight: 800,
    letterSpacing: '-0.02em',
    color: '#38bdf8',
  },
  body: {
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  title: {
    fontSize: tokens.fontSizeHero700,
    fontWeight: 700,
    color: tokens.colorNeutralForeground1,
    margin: 0,
  },
  highlightGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: tokens.spacingHorizontalM,
    margin: `${tokens.spacingVerticalM} 0`,
  },
  infoBox: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke3),
  },
  statusBanner: {
    padding: tokens.spacingVerticalL,
    borderRadius: tokens.borderRadiusMedium,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    fontWeight: 600,
  },
});

export default function CandidateOfferPortalPage() {
  const styles = useStyles();
  const params = useParams();
  const token = params?.token as string;

  const [state, setState] = useState<{ token: string; offer?: OfferCapabilityDetails; error?: string }>();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [responseDraft, setResponseDraft] = useState<{ token: string; action: 'accept' | 'decline' }>();
  const [responseError, setResponseError] = useState<{ token: string; message: string; unknown: boolean }>();
  const [reason, setReason] = useState('');
  const [responding, setResponding] = useState(false);
  const responseLock = useRef(false);
  const draft = responseDraft?.token === token ? responseDraft : undefined;
  const failure = responseError?.token === token ? responseError : undefined;
  const current = state?.token === token ? state : undefined;
  const offer = current?.offer;
  const error = current?.error;
  const loading = !current;

  useEffect(() => {
    if (!token) return;
    const abort = new AbortController();
    fetch('/api/offer-access', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      credentials: 'omit',
      signal: abort.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error('The offer link is unavailable.');
      const offer: OfferCapabilityDetails = await response.json();
      if (!abort.signal.aborted) setState({ token, offer });
    }).catch(() => {
      if (!abort.signal.aborted) setState({ token, error: 'The offer link is unavailable.' });
    });
    return () => abort.abort();
  }, [token]);

  async function downloadOffer() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const response = await fetch('/api/offer-access?document=1', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
      });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
        throw new Error('Offer document unavailable.');
      }
      const url = URL.createObjectURL(new Blob([await response.blob()], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'offer-letter.html';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError('Offer document is unavailable.');
    } finally {
      setDownloading(false);
    }
  }

  async function submitOfferResponse() {
    if (!draft || responseLock.current) return;
    responseLock.current = true;
    setResponding(true);
    const expected = draft.action === 'accept' ? 'accepted' : 'declined';
    try {
      const response = await fetch('/api/offer-access', {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: draft.action, reason: draft.action === 'decline' ? reason : undefined }),
      });
      if (!response.ok && response.status < 500 && !failure?.unknown) {
        setResponseError({ token, unknown: false, message: 'The response was rejected. Reload the offer for its current status.' });
        setResponseDraft(undefined);
        return;
      }
      if (!response.ok || (await response.json()).status !== expected) throw new Error('Offer response unconfirmed');
      setState((previous) => previous?.token === token && previous.offer
        ? { token, offer: { ...previous.offer, status: expected } } : previous);
      setResponseDraft(undefined);
      setResponseError(undefined);
    } catch {
      setResponseError({ token, unknown: true, message: 'Confirmation is unavailable. Retry the same response or reload the offer.' });
    } finally {
      responseLock.current = false;
      setResponding(false);
    }
  }

  if (loading) {
    return (
      <div className={styles.container}>
        <Spinner label="Loading offer details..." size="large" />
      </div>
    );
  }

  if (error || !offer) {
    return (
      <div className={styles.container}>
        <div className={styles.card} style={{ padding: '40px', textAlign: 'center' }}>
          <DismissCircle24Filled primaryFill={tokens.colorPaletteRedForeground1} style={{ fontSize: 48 }} />
          <h2>Unable to Load Offer</h2>
          <p>{error || 'This offer link may be expired, revoked, or invalid.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <div>
            <div className={styles.brand}>VectorHire</div>
            <div style={{ fontSize: tokens.fontSizeBase200, opacity: 0.8, marginTop: 4 }}>
              Formal Employment Offer
            </div>
          </div>
          <div>
            {offer.status === 'accepted' && (
              <Badge appearance="filled" color="success" size="large">
                Acceptance Recorded
              </Badge>
            )}
            {offer.status === 'declined' && (
              <Badge appearance="filled" color="danger" size="large">
                Decline Recorded
              </Badge>
            )}
            {offer.status === 'sent' && (
              <Badge appearance="filled" color="brand" size="large">
                Offer recorded
              </Badge>
            )}
          </div>
        </div>

        <div className={styles.body}>
          <div>
            <h1 className={styles.title}>Offer for {offer.candidateName}</h1>
            <p style={{ color: tokens.colorNeutralForeground3, marginTop: 4 }}>
              Congratulations! VectorHire is pleased to offer you the position of{' '}
              <strong>{offer.roleTitle}</strong>.
            </p>
          </div>

          {offer.status === 'accepted' && (
            <div
              className={styles.statusBanner}
              style={{ backgroundColor: '#dcfce7', color: '#166534' }}
            >
              <CheckmarkCircle24Filled primaryFill="#16a34a" />
              <span>An acceptance is recorded for this offer.</span>
            </div>
          )}

          {offer.status === 'declined' && (
            <div
              className={styles.statusBanner}
              style={{ backgroundColor: '#fee2e2', color: '#991b1b' }}
            >
              <DismissCircle24Filled primaryFill="#dc2626" />
              <span>A decline is recorded for this offer.</span>
            </div>
          )}

          <div className={styles.highlightGrid}>
            <div className={styles.infoBox}>
              <Briefcase20Regular style={{ color: tokens.colorBrandForeground1 }} />
              <div>
                <div style={{ fontSize: 12, color: tokens.colorNeutralForeground4 }}>Role</div>
                <div style={{ fontWeight: 600 }}>{offer.roleTitle}</div>
              </div>
            </div>

            <div className={styles.infoBox}>
              <Money20Regular style={{ color: tokens.colorPaletteGreenForeground1 }} />
              <div>
                <div style={{ fontSize: 12, color: tokens.colorNeutralForeground4 }}>Annual Compensation</div>
                <div style={{ fontWeight: 700, color: tokens.colorPaletteGreenForeground1 }}>
                  {offer.currency} {Number(offer.annualSalary).toLocaleString()}
                </div>
              </div>
            </div>

            <div className={styles.infoBox}>
              <Calendar20Regular style={{ color: tokens.colorBrandForeground1 }} />
              <div>
                <div style={{ fontSize: 12, color: tokens.colorNeutralForeground4 }}>Start Date</div>
                <div style={{ fontWeight: 600 }}>
                  {new Date(offer.startDate).toLocaleDateString()}
                </div>
              </div>
            </div>

            <div className={styles.infoBox}>
              <Clock20Regular style={{ color: tokens.colorPaletteYellowForeground1 }} />
              <div>
                <div style={{ fontSize: 12, color: tokens.colorNeutralForeground4 }}>Offer Expiration</div>
                <div style={{ fontWeight: 600 }}>
                  {new Date(offer.expirationDate).toLocaleDateString()}
                </div>
              </div>
            </div>
          </div>

          <div>
            <Button onClick={downloadOffer} disabled={downloading} icon={<ArrowDownload24Regular />}>
              {downloading ? 'Downloading…' : 'Download offer letter'}
            </Button>
            {downloadError && <p role="alert">{downloadError}</p>}
            {offer.status === 'sent' && <div>
              {!draft && <div>
                <Button onClick={() => setResponseDraft({ token, action: 'accept' })}>Accept offer</Button>{' '}
                <Button onClick={() => setResponseDraft({ token, action: 'decline' })}>Decline offer</Button>
              </div>}
              {draft && <>
                {draft.action === 'decline' && <Field label="Reason for declining (optional)">
                  <Textarea value={reason} maxLength={1000} disabled={responding || failure?.unknown}
                    onChange={(_, data) => setReason(data.value)} />
                </Field>}
                <Button appearance="primary" disabled={responding} onClick={submitOfferResponse}>
                  {responding ? 'Checking response…' : failure?.unknown ? 'Retry same response' : `Confirm ${draft.action === 'accept' ? 'acceptance' : 'decline'}`}
                </Button>{' '}
                <Button disabled={responding || failure?.unknown} onClick={() => setResponseDraft(undefined)}>Cancel</Button>
              </>}
              {failure && <p role="alert">{failure.message}</p>}
            </div>}
          </div>
        </div>
      </div>
    </div>
  );
}
