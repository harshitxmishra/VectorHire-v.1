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
import { useEffect, useState } from 'react';
import { HelloPreloader } from '@/components/portfolio-theme/HelloPreloader';
import { ThreeCoreCanvas } from '@/components/portfolio-theme/ThreeCoreCanvas';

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
  const [showPreloader, setShowPreloader] = useState(false);

  useEffect(() => {
    try {
      if (!sessionStorage.getItem('vh_preloader_seen')) {
        setShowPreloader(true);
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }, []);

  const handlePreloaderDone = () => {
    setShowPreloader(false);
    try {
      sessionStorage.setItem('vh_preloader_seen', '1');
    } catch {
      // Ignore
    }
  };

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
    'COMMIT-PINNED GITHUB INTERROGATION',
    '3-AGENT HIRING COMMITTEE',
    'BULLMQ WORKERS ONLINE',
  ];

  return (
    <MainLayout>
      {showPreloader && <HelloPreloader onComplete={handlePreloaderDone} />}
      <div className={styles.container}>
        {/* Error Banner */}
        {error ? (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        ) : null}

        {/* Editorial Hero Command Center + 3D Computational Core */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.35fr) minmax(260px, 0.65fr)',
            gap: '20px',
            padding: '24px',
            backgroundColor: 'var(--card-bg)',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              className="font-mono-editorial"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '10px',
                letterSpacing: '0.16em',
                color: 'var(--text-gray-color)',
                textTransform: 'uppercase',
              }}
            >
              <span>[ 01 // RECRUITER COMMAND CENTER ]</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--pill-bg)',
                  color: '#10b981',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: '#10b981' }} />
                LIVE NODE
              </span>
            </div>

            <h1
              className="font-condensed"
              style={{
                fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)',
                fontWeight: 900,
                lineHeight: 0.9,
                letterSpacing: '-0.02em',
                color: 'var(--text-color)',
                margin: 0,
              }}
            >
              <span className="hero-word">
                {'COMMAND'.split('').map((ch, i) => (
                  <span key={i} className="hero-letter">
                    {ch}
                  </span>
                ))}
                <span style={{ width: '12px' }} />
                {'CENTER'.split('').map((ch, i) => (
                  <span key={i} className="hero-letter" style={{ color: 'var(--text-gray-color)' }}>
                    {ch}
                  </span>
                ))}
              </span>
            </h1>

            <p
              className="font-mono-editorial"
              style={{
                fontSize: '12px',
                lineHeight: 1.6,
                color: 'var(--text-gray-color)',
                margin: 0,
                maxWidth: '600px',
              }}
            >
              Continuous talent intelligence, 8-stage pipeline orchestration, GitHub repository interrogation, and
              3-agent hiring committee evaluation.
            </p>

            <div className={styles.headerActions}>
              <Link href="/candidates" style={{ textDecoration: 'none' }}>
                <Button size="small" appearance="secondary" icon={<People16Regular />} className={styles.actionButton}>
                  Candidates
                </Button>
              </Link>

              <Link href="/job-descriptions" style={{ textDecoration: 'none' }}>
                <Button size="small" appearance="secondary" icon={<DocumentText16Regular />} className={styles.actionButton}>
                  Jobs & Matching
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

          <div
            style={{
              border: '1px solid var(--border-color)',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-color)',
              overflow: 'hidden',
            }}
          >
            <div
              className="font-mono-editorial"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderBottom: '1px solid var(--border-color)',
                fontSize: '10px',
                color: 'var(--text-gray-color)',
              }}
            >
              <span>COMPUTATIONAL CORE // 3D</span>
              <span style={{ color: '#10b981' }}>ONLINE</span>
            </div>
            <div style={{ height: '190px', width: '100%' }}>
              <ThreeCoreCanvas />
            </div>
          </div>
        </div>

        {/* Live Workspace Marquee Ticker */}
        <div
          className="ticker-wrap font-mono-editorial"
          style={{
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            padding: '10px 0',
            backgroundColor: 'var(--card-bg)',
            fontSize: '11px',
            letterSpacing: '0.12em',
            color: 'var(--text-gray-color)',
          }}
        >
          <div className="ticker-content">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span key={idx} style={{ padding: '0 24px' }}>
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
