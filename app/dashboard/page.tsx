'use client';

import { MainLayout } from '@/components/layout/main-layout';
import { KPICards } from '@/components/dashboard/kpi-cards';
import { RecruiterAttentionCenter } from '@/components/dashboard/recruiter-attention-center';
import { UpcomingInterviewsWidget } from '@/components/dashboard/upcoming-interviews-widget';
import { ActiveJobsWidget } from '@/components/dashboard/active-jobs-widget';
import { RecentActivityFeed } from '@/components/dashboard/recent-activity-feed';
import { PriorityCandidatesWidget } from '@/components/dashboard/priority-candidates-widget';
import { AnalyticsSection } from '@/components/dashboard/analytics-section';
import {
  makeStyles,
  tokens,
  shorthands,
  Button,
  MessageBar,
  MessageBarBody,
  Badge,
  Spinner,
} from '@fluentui/react-components';
import {
  ArrowClockwise16Regular,
  People16Regular,
  DocumentText16Regular,
  Calendar16Regular,
  WindowAd20Regular,
} from '@fluentui/react-icons';
import Link from 'next/link';
import { useAppData } from '@/lib/hooks/use-app-data';
import { useAppToast } from '@/lib/hooks/use-app-toast';
import { useState } from 'react';
import { VECTORHIRE_APPS } from '@/components/os/VectorHireApps';
import { getAppIcon } from '@/components/os/OdooAppLauncher';

const useStyles = makeStyles({
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  headerBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '16px',
    padding: '16px 20px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  headerTitleGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
  bannerTitle: {
    fontSize: '18px',
    fontWeight: 650,
    letterSpacing: '-0.02em',
    color: tokens.colorNeutralForeground1,
  },
  bannerSubtitle: {
    fontSize: '12px',
    color: tokens.colorNeutralForeground3,
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  actionButton: {
    fontSize: '12px',
  },
  commandGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '20px',
    '@media (max-width: 1024px)': {
      gridTemplateColumns: '1fr',
    },
  },
  column: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: '8px',
    marginBottom: '4px',
  },
  sectionTitle: {
    fontSize: '14px',
    fontWeight: 650,
    letterSpacing: '-0.01em',
    color: tokens.colorNeutralForeground1,
  },
});

export default function DashboardPage() {
  const styles = useStyles();
  const notify = useAppToast();
  const {
    candidates,
    interviews,
    jobs,
    timelineEvents,
    collegeGroups,
    scoreBuckets,
    kpis,
    loading,
    error,
    reload,
  } = useAppData();

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
    notify('Dashboard pipeline data refreshed.', 'success');
  };

  const tickerItems = [
    `CANDIDATES: ${candidates.length}`,
    `OPEN JOBS: ${jobs.length}`,
    `INTERVIEWS: ${interviews.length}`,
    'LIVING CANDIDATE DATABASE',
    'COMMIT-PINNED GITHUB EVIDENCE',
    '3-AGENT HIRING COMMITTEE',
  ];

  return (
    <MainLayout>
      <div className={styles.container}>
        {/* Error Banner */}
        {error ? (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        ) : null}

        {/* VectorHire OS Header (Odoo + Recruitly Clean Command Center — no 3D core) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            padding: '22px 24px',
            backgroundColor: 'var(--vh-surface)',
            borderRadius: '14px',
            border: '1px solid var(--vh-border)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div
                className="font-mono-editorial"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '10px',
                  letterSpacing: '0.12em',
                  color: 'var(--vh-ink-muted)',
                }}
              >
                <span>VECTORHIRE OS // COMMAND CENTER</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(34, 211, 238, 0.14)',
                    color: 'var(--vh-secondary)',
                    fontWeight: 700,
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'var(--vh-secondary)' }} />
                  LIVE WORKSPACE
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '28px', fontWeight: 800, margin: 0 }}>
                  All your recruiting on <span style={{ color: 'var(--vh-primary-text)' }}>one scoreboard</span>
                </h1>
                <span
                  className="font-hand"
                  style={{ fontSize: '22px', fontWeight: 700, color: 'var(--vh-secondary)' }}
                >
                  simple, efficient, evidence-driven
                </span>
              </div>
            </div>

            <div className={styles.headerActions}>
              <Link href="/candidates" style={{ textDecoration: 'none' }}>
                <Button size="small" appearance="secondary" icon={<People16Regular />} className={styles.actionButton}>
                  Candidates
                </Button>
              </Link>
              <Link href="/job-descriptions" style={{ textDecoration: 'none' }}>
                <Button size="small" appearance="secondary" icon={<DocumentText16Regular />} className={styles.actionButton}>
                  Jobs &amp; Matching
                </Button>
              </Link>
              <Link href="/interview-scheduling" style={{ textDecoration: 'none' }}>
                <Button size="small" appearance="secondary" icon={<Calendar16Regular />} className={styles.actionButton}>
                  Interviews
                </Button>
              </Link>
              <Button
                size="small"
                appearance="primary"
                icon={refreshing ? <Spinner size="tiny" /> : <ArrowClockwise16Regular />}
                disabled={loading || refreshing}
                onClick={handleRefresh}
                className={styles.actionButton}
              >
                {refreshing ? 'Syncing...' : 'Sync Pipeline'}
              </Button>
            </div>
          </div>

          {/* Odoo-inspired Quick-Launch App Tiles inside Dashboard */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '10px',
              paddingTop: '14px',
              borderTop: '1px solid var(--vh-border)',
            }}
          >
            {VECTORHIRE_APPS.filter((a) => a.id !== 'dashboard' && a.id !== 'settings').slice(0, 6).map((app) => (
              <Link
                key={app.id}
                href={app.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--vh-border)',
                  backgroundColor: 'var(--vh-bg)',
                  transition: 'transform 0.15s ease',
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '9px',
                    backgroundColor: app.bgTint,
                    color: app.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {getAppIcon(app.id)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--vh-ink)' }}>
                    {app.label}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--vh-ink-muted)' }}>{app.badge}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Live Workspace Marquee Ticker */}
        <div
          className="ticker-wrap font-mono-editorial"
          style={{
            border: '1px solid var(--vh-border)',
            borderRadius: '10px',
            padding: '9px 0',
            backgroundColor: 'var(--vh-surface)',
            fontSize: '11px',
            letterSpacing: '0.1em',
            color: 'var(--vh-ink-muted)',
          }}
        >
          <div className="ticker-content">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span key={idx} style={{ padding: '0 22px' }}>
                ◆ {item}
              </span>
            ))}
          </div>
        </div>

        {/* Primary KPI Metric Strip */}
        <div>
          <KPICards data={kpis} isLoading={loading} />
        </div>

        {/* Recruiter Attention Center ("Needs Attention") */}
        <div>
          <RecruiterAttentionCenter
            candidates={candidates}
            interviews={interviews}
            jobs={jobs}
            isLoading={loading}
          />
        </div>

        {/* 2-Column Command Grid */}
        <div className={styles.commandGrid}>
          {/* Left Column: Upcoming Interviews + Priority Candidates */}
          <div className={styles.column}>
            <UpcomingInterviewsWidget
              interviews={interviews}
              isLoading={loading}
            />

            <PriorityCandidatesWidget
              candidates={candidates}
              isLoading={loading}
            />
          </div>

          {/* Right Column: Active Jobs + Recent Activity Feed */}
          <div className={styles.column}>
            <ActiveJobsWidget
              jobs={jobs}
              isLoading={loading}
            />

            <RecentActivityFeed
              events={timelineEvents}
              isLoading={loading}
            />
          </div>
        </div>

        {/* Bottom Section: Pipeline Analytics & Talent Yield */}
        <div>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>Talent Analytics & Yield Distribution</span>
          </div>
          <AnalyticsSection
            candidates={candidates}
            collegeGroups={collegeGroups}
            scoreBuckets={scoreBuckets}
          />
        </div>
      </div>
    </MainLayout>
  );
}
