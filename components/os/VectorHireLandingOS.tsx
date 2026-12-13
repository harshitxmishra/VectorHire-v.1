'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight16Regular,
  CheckmarkCircle16Regular,
  WeatherMoon16Regular,
  WeatherSunny16Regular,
} from '@fluentui/react-icons';
import { useThemeMode } from '@/app/providers';
import { useAuth } from '@/lib/context/auth-context';
import { SplitVLogo } from './SplitVLogo';
import { OdooAppLauncher } from './OdooAppLauncher';
import { AskAiBadges } from './AskAiBadges';

const RECRUITLY_PILLARS = [
  {
    tag: 'LIVING DATABASE',
    title: 'Records that stay current',
    body: 'Commit-pinned GitHub snapshots, parsed resumes, and timeline events stay structured and auditable across every stage.',
  },
  {
    tag: 'MATCH & SHORTLIST',
    title: 'Why this candidate fits — with reasons',
    body: 'Every rubric score cites exact source file paths, line ranges, and evidence excerpts instead of opaque AI numbers.',
  },
  {
    tag: 'PIPELINE TO PLACEMENT',
    title: 'Job to offer on one board',
    body: 'Move seamlessly from CSV/PDF intake and 3-agent committee debates to Google Meet interviews and HMAC-signed offers.',
  },
  {
    tag: 'THE SCOREBOARD',
    title: 'Live KPIs for the whole team',
    body: 'Every assessment, test score, interview slot, and funnel stage becomes a clean metric on your recruiter scoreboard.',
  },
];

const FAQS = [
  {
    q: 'How does VectorHire evaluate candidates without hallucinating?',
    a: 'VectorHire uses bounded ReAct repository inspection (150-line chunks, max 5 turns), commit-pinned citations, and explicit partial/unavailable retrieval states — never fabricating missing code.',
  },
  {
    q: 'Does AI make automated hiring or rejection decisions?',
    a: 'No. Every AI evaluation, 3-agent hiring committee transcript, and outbound sourcing draft (gated by PENDING_HUMAN_APPROVAL) serves solely as decision support for human recruiters.',
  },
  {
    q: 'Are all apps inside one unified VectorHire OS?',
    a: 'Yes. Dashboard, Campaigns, Candidates, Job Descriptions, Evidence Workbench, Outbound Sourcing, AI Evaluation, GitHub Insights, Assessments, Interviews, and Analytics all run inside one connected workspace.',
  },
];

export function VectorHireLandingOS() {
  const router = useRouter();
  const { mode, setMode } = useThemeMode();
  const { user, signUpWithPassword, signInWithPassword } = useAuth();

  const [authTab, setAuthTab] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [openFaq, setOpenFaq] = useState<number>(0);

  async function handleIdentitySubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthMsg(null);
    setAuthBusy(true);
    try {
      if (authTab === 'signup') {
        const res = await signUpWithPassword(workEmail.trim(), password, fullName.trim());
        if (res.error) {
          setAuthMsg({ type: 'error', text: res.error });
        } else if (res.requiresEmailConfirmation) {
          setAuthMsg({
            type: 'success',
            text: 'Recruiter ID created! Confirm your email inbox, then sign in.',
          });
          setAuthTab('signin');
        } else {
          router.push('/dashboard');
        }
      } else {
        const res = await signInWithPassword(workEmail.trim(), password);
        if (res.error) {
          setAuthMsg({ type: 'error', text: res.error });
        } else {
          router.push('/dashboard');
        }
      }
    } catch (err) {
      setAuthMsg({ type: 'error', text: err instanceof Error ? err.message : 'Authentication failed.' });
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--vh-bg)',
        color: 'var(--vh-ink)',
        fontFamily: 'var(--font-sans), Inter, sans-serif',
      }}
    >
      {/* Recruitly-inspired Metaroute / Joined-This-Week Live Banner */}
      <div
        style={{
          backgroundColor: 'var(--vh-primary)',
          color: '#ffffff',
          padding: '8px 16px',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <span
          className="font-mono-editorial"
          style={{
            padding: '2px 8px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(34, 211, 238, 0.22)',
            color: '#e0f2fe',
            fontSize: '10px',
            fontWeight: 700,
            letterSpacing: '0.08em',
          }}
        >
          METAROUTE // LIVE
        </span>
        <span>48 engineering teams &amp; 192 recruiters joined VectorHire OS this week</span>
        <Link href="#identity" style={{ textDecoration: 'underline', fontWeight: 600, color: '#a5f3fc' }}>
          Build your ID →
        </Link>
      </div>

      {/* Clean Sticky Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          backgroundColor: 'var(--vh-surface)',
          borderBottom: '1px solid var(--vh-border)',
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            padding: '12px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <SplitVLogo size={36} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '18px', letterSpacing: '-0.02em' }}>
                VectorHire
              </div>
              <div
                className="font-mono-editorial"
                style={{ fontSize: '9px', letterSpacing: '0.14em', color: 'var(--vh-ink-muted)' }}
              >
                RECRUITING OS
              </div>
            </div>
          </Link>

          <nav style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap', fontSize: '13px', fontWeight: 500 }}>
            <a href="#apps" className="link-line">Apps</a>
            <a href="#platform" className="link-line">Platform</a>
            <a href="#compare" className="link-line">Compare</a>
            <a href="#about" className="link-line">About</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle light/dark mode"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                border: '1px solid var(--vh-border)',
                backgroundColor: 'var(--vh-surface-muted)',
                color: 'var(--vh-ink)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {mode === 'dark' ? <WeatherSunny16Regular /> : <WeatherMoon16Regular />}
            </button>

            <Link
              href="/login"
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid var(--vh-border)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Sign in
            </Link>

            <Link
              href="/dashboard"
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                backgroundColor: 'var(--vh-primary)',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Open OS
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* ODOO-INSPIRED HERO + INLINE RECRUITER ID BUILDER */}
        <section
          id="identity"
          style={{
            padding: '64px 24px 72px',
            borderBottom: '1px solid var(--vh-border)',
            backgroundColor: 'var(--vh-surface)',
          }}
        >
          <div
            style={{
              maxWidth: '1280px',
              margin: '0 auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: '44px',
              alignItems: 'center',
            }}
          >
            {/* Left: Odoo Headline Typography with Caveat Hand-drawn Underline */}
            <div>
              <div
                className="font-mono-editorial"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '5px 12px',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--vh-surface-muted)',
                  border: '1px solid var(--vh-border)',
                  fontSize: '11px',
                  marginBottom: '20px',
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '9999px', backgroundColor: 'var(--vh-secondary)' }} />
                <span>ALL-IN-ONE EVIDENCE-DRIVEN RECRUITMENT OS</span>
              </div>

              <h1
                style={{
                  fontSize: 'clamp(2.8rem, 5.2vw, 4.5rem)',
                  fontWeight: 800,
                  lineHeight: 1.05,
                  letterSpacing: '-0.03em',
                  margin: '0 0 18px 0',
                }}
              >
                All your recruiting on{' '}
                <span style={{ position: 'relative', display: 'inline-block', color: 'var(--vh-primary-text)' }}>
                  one platform
                  <svg
                    viewBox="0 0 260 18"
                    fill="none"
                    style={{ position: 'absolute', left: 0, bottom: '-8px', width: '100%', height: '14px' }}
                  >
                    <path
                      d="M3 13C62 4 195 3 257 11"
                      stroke="var(--vh-secondary)"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                .
              </h1>

              <p
                style={{
                  fontFamily: 'var(--font-hand), Caveat, cursive',
                  fontSize: 'clamp(1.75rem, 3vw, 2.3rem)',
                  fontWeight: 700,
                  color: 'var(--vh-secondary)',
                  margin: '16px 0 14px 0',
                }}
              >
                Simple, efficient, yet evidence-driven!
              </p>

              <p
                style={{
                  fontSize: '15px',
                  lineHeight: 1.7,
                  color: 'var(--vh-ink-muted)',
                  maxWidth: '560px',
                  margin: '0 0 28px 0',
                }}
              >
                Unify candidate pipelines, GitHub repository interrogation, 3-agent hiring committee
                debates, outbound HITL sourcing, interviews, and HMAC offers inside one operating system.
              </p>

              {/* Visual Recruiting Product Preview Strip */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '12px',
                }}
              >
                {[
                  { label: 'Pipeline Board', val: '8 Stages', accent: 'var(--vh-primary-text)' },
                  { label: 'GitHub Citations', val: 'Commit-Pinned', accent: 'var(--vh-secondary)' },
                  { label: 'Hiring Committee', val: '3 AI Agents', accent: 'var(--vh-primary-text)' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid var(--vh-border)',
                      backgroundColor: 'var(--vh-bg)',
                    }}
                  >
                    <div style={{ fontSize: '11px', color: 'var(--vh-ink-muted)' }}>{stat.label}</div>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: stat.accent, marginTop: '2px' }}>
                      {stat.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Build Your Recruiter ID & Workspace Card */}
            <div
              style={{
                padding: '28px',
                borderRadius: '18px',
                border: '1px solid var(--vh-border)',
                backgroundColor: 'var(--vh-bg)',
                boxShadow: '0 22px 50px -20px rgba(17, 24, 39, 0.16)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <SplitVLogo size={26} />
                  <span
                    className="font-mono-editorial"
                    style={{ fontSize: '11px', fontWeight: 700, color: 'var(--vh-ink-muted)' }}
                  >
                    RECRUITER ID SETUP
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {(['signup', 'signin'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => { setAuthTab(t); setAuthMsg(null); }}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: '1px solid var(--vh-border)',
                        backgroundColor: authTab === t ? 'var(--vh-primary)' : 'var(--vh-surface)',
                        color: authTab === t ? '#ffffff' : 'var(--vh-ink)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {t === 'signup' ? 'Create ID' : 'Sign In'}
                    </button>
                  ))}
                </div>
              </div>

              <h2 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0' }}>
                {user
                  ? `Welcome back, ${user.name}`
                  : authTab === 'signup'
                  ? 'Start now — build your Recruiter ID'
                  : 'Sign in to your VectorHire workspace'}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--vh-ink-muted)', margin: '0 0 18px 0' }}>
                {user
                  ? 'Your workspace session is ready. Launch any VectorHire OS app below.'
                  : 'Free local workspace with full pipeline, evidence workbench, and interview tools.'}
              </p>

              {user ? (
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <Link
                    href="/dashboard"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '11px 18px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--vh-primary)',
                      color: '#ffffff',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    <span>Launch Dashboard</span>
                    <ArrowRight16Regular />
                  </Link>
                  <Link
                    href="/candidates"
                    style={{
                      padding: '11px 18px',
                      borderRadius: '10px',
                      border: '1px solid var(--vh-border)',
                      backgroundColor: 'var(--vh-surface)',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    Open Candidates
                  </Link>
                </div>
              ) : (
                <form onSubmit={(e) => void handleIdentitySubmit(e)} style={{ display: 'grid', gap: '12px' }}>
                  {authMsg && (
                    <div
                      role={authMsg.type === 'error' ? 'alert' : 'status'}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid var(--vh-border)',
                        backgroundColor: 'var(--vh-surface)',
                        fontSize: '12px',
                      }}
                    >
                      {authMsg.text}
                    </div>
                  )}
                  {authTab === 'signup' && (
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full Name (e.g. Alex Mercer)"
                      style={{
                        padding: '11px 14px',
                        borderRadius: '10px',
                        border: '1px solid var(--vh-border)',
                        backgroundColor: 'var(--vh-surface)',
                        color: 'var(--vh-ink)',
                        fontSize: '13px',
                      }}
                    />
                  )}
                  <input
                    type="email"
                    required
                    value={workEmail}
                    onChange={(e) => setWorkEmail(e.target.value)}
                    placeholder="Work Email (recruiter@company.com)"
                    style={{
                      padding: '11px 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--vh-border)',
                      backgroundColor: 'var(--vh-surface)',
                      color: 'var(--vh-ink)',
                      fontSize: '13px',
                    }}
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min 6 characters)"
                    style={{
                      padding: '11px 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--vh-border)',
                      backgroundColor: 'var(--vh-surface)',
                      color: 'var(--vh-ink)',
                      fontSize: '13px',
                    }}
                  />
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                    <button
                      type="submit"
                      disabled={authBusy}
                      style={{
                        flex: 1,
                        padding: '12px 18px',
                        borderRadius: '10px',
                        border: 'none',
                        backgroundColor: 'var(--vh-primary)',
                        color: '#ffffff',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {authBusy
                        ? 'Processing...'
                        : authTab === 'signup'
                        ? 'Create Recruiter ID & Enter OS'
                        : 'Sign In to VectorHire OS'}
                    </button>
                    <Link
                      href="/preview"
                      style={{
                        padding: '12px 16px',
                        borderRadius: '10px',
                        border: '1px solid var(--vh-border)',
                        backgroundColor: 'var(--vh-surface)',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      Live Demo Tour
                    </Link>
                  </div>
                </form>
              )}

              <div
                style={{
                  marginTop: '16px',
                  paddingTop: '14px',
                  borderTop: '1px solid var(--vh-border)',
                  display: 'flex',
                  gap: '16px',
                  flexWrap: 'wrap',
                  fontSize: '12px',
                  color: 'var(--vh-ink-muted)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <CheckmarkCircle16Regular style={{ color: 'var(--vh-secondary)' }} /> 12 Integrated Apps
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <CheckmarkCircle16Regular style={{ color: 'var(--vh-secondary)' }} /> GitHub Evidence Grounded
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ODOO-INSPIRED APP LAUNCHER & EXPANDING WORKFLOW PREVIEW */}
        <section id="apps" style={{ padding: '72px 24px', borderBottom: '1px solid var(--vh-border)', scrollMarginTop: '72px' }}>
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 44px' }}>
              <div
                className="font-mono-editorial"
                style={{ fontSize: '11px', letterSpacing: '0.14em', color: 'var(--vh-secondary)', fontWeight: 700, marginBottom: '10px' }}
              >
                VECTORHIRE OPERATING SYSTEM SUITE
              </div>
              <h2 style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)', fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.025em', margin: '0 0 12px 0' }}>
                Click any app icon to preview &amp; launch
              </h2>
              <p style={{ fontSize: '15px', color: 'var(--vh-ink-muted)', margin: 0 }}>
                Every VectorHire module — from Dashboard and Candidates to Outbound Sourcing and Evidence Workbench —
                connects into one shared workspace.
              </p>
            </div>

            <OdooAppLauncher />
          </div>
        </section>

        {/* RECRUITLY CORE PLATFORM PILLARS + VISUAL BOARD PREVIEW */}
        <section
          id="platform"
          style={{
            padding: '72px 24px',
            borderBottom: '1px solid var(--vh-border)',
            backgroundColor: 'var(--vh-surface)',
            scrollMarginTop: '72px',
          }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div style={{ marginBottom: '36px' }}>
              <div className="font-mono-editorial" style={{ fontSize: '11px', color: 'var(--vh-secondary)', fontWeight: 700 }}>
                RECRUITMENT WORKFLOW INTELLIGENCE
              </div>
              <h2 style={{ fontSize: 'clamp(2rem, 3.8vw, 3rem)', fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.025em', margin: '8px 0 0 0' }}>
                Designed for high-signal engineering hiring
              </h2>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '18px',
                marginBottom: '40px',
              }}
            >
              {RECRUITLY_PILLARS.map((p) => (
                <div
                  key={p.title}
                  style={{
                    padding: '24px',
                    borderRadius: '14px',
                    border: '1px solid var(--vh-border)',
                    backgroundColor: 'var(--vh-bg)',
                  }}
                >
                  <span
                    className="font-mono-editorial"
                    style={{
                      display: 'inline-block',
                      padding: '3px 10px',
                      borderRadius: '9999px',
                      backgroundColor: 'var(--vh-surface)',
                      border: '1px solid var(--vh-border)',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: 'var(--vh-primary-text)',
                      marginBottom: '12px',
                    }}
                  >
                    {p.tag}
                  </span>
                  <h3 style={{ fontSize: '20px', fontWeight: 700, margin: '0 0 8px 0' }}>{p.title}</h3>
                  <p style={{ fontSize: '13px', lineHeight: 1.65, color: 'var(--vh-ink-muted)', margin: 0 }}>
                    {p.body}
                  </p>
                </div>
              ))}
            </div>

            {/* Visual Annotated Pipeline Illustration */}
            <div
              id="compare"
              style={{
                borderRadius: '16px',
                border: '1px solid var(--vh-border)',
                backgroundColor: 'var(--vh-bg)',
                padding: '28px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '24px',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ fontSize: '26px', fontWeight: 800, margin: '0 0 10px 0' }}>
                  VectorHire replaces fragmented hiring stacks
                </h3>
                <p style={{ fontSize: '14px', lineHeight: 1.65, color: 'var(--vh-ink-muted)', margin: '0 0 16px 0' }}>
                  Stop stitching together disconnected ATS spreadsheets, manual GitHub tab-switching,
                  unstructured interview notes, and separate calendar tools.
                </p>
                <Link
                  href="/candidates"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--vh-secondary)',
                  }}
                >
                  Explore the Candidate Pipeline <ArrowRight16Regular />
                </Link>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '10px',
                }}
              >
                {[
                  ['01 · Applied', 'CSV / PDF Atomic Intake'],
                  ['02 · GitHub Audit', 'Commit-Pinned Excerpts'],
                  ['03 · Committee', 'Advocate vs Skeptic SSE'],
                  ['04 · Offer Portal', 'HMAC-Signed Acceptance'],
                ].map(([stage, desc]) => (
                  <div
                    key={stage}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      backgroundColor: 'var(--vh-surface)',
                      border: '1px solid var(--vh-border)',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--vh-secondary)' }}>{stage}</div>
                    <div style={{ fontSize: '12px', color: 'var(--vh-ink-muted)', marginTop: '4px' }}>
                      {desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ABOUT VECTORHIRE + QUESTIONS RECRUITERS ASK */}
        <section id="about" style={{ padding: '72px 24px', borderBottom: '1px solid var(--vh-border)', scrollMarginTop: '72px' }}>
          <div style={{ maxWidth: '980px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: '36px' }}>
              <div className="font-mono-editorial" style={{ fontSize: '11px', color: 'var(--vh-secondary)', fontWeight: 700 }}>
                ABOUT VECTORHIRE &amp; FAQ
              </div>
              <h2 style={{ fontSize: 'clamp(1.9rem, 3.5vw, 2.8rem)', fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.025em', margin: '8px 0 0 0' }}>
                Questions recruiters ask
              </h2>
            </div>

            <div style={{ display: 'grid', gap: '12px' }}>
              {FAQS.map((item, idx) => (
                <div
                  key={item.q}
                  style={{
                    borderRadius: '12px',
                    border: '1px solid var(--vh-border)',
                    backgroundColor: 'var(--vh-surface)',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                    style={{
                      width: '100%',
                      padding: '18px 20px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      backgroundColor: 'transparent',
                      border: 'none',
                      color: 'var(--vh-ink)',
                      fontSize: '15px',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span>{item.q}</span>
                    <span>{openFaq === idx ? '−' : '+'}</span>
                  </button>
                  {openFaq === idx && (
                    <div
                      style={{
                        padding: '0 20px 18px 20px',
                        fontSize: '13px',
                        lineHeight: 1.65,
                        color: 'var(--vh-ink-muted)',
                      }}
                    >
                      {item.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* RECRUITLY-INSPIRED MULTI-COLUMN FOOTER + FLOATING AI BADGES ON RIGHT */}
      <footer
        style={{
          backgroundColor: 'var(--vh-surface)',
          padding: '64px 24px 36px',
        }}
      >
        <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '32px',
              paddingBottom: '44px',
              borderBottom: '1px solid var(--vh-border)',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                <SplitVLogo size={30} />
                <span style={{ fontWeight: 800, fontSize: '16px' }}>VectorHire</span>
              </div>
              <p style={{ fontSize: '12px', lineHeight: 1.65, color: 'var(--vh-ink-muted)', margin: 0 }}>
                Your all-in-one AI technical recruiting OS — combining candidate pipelines,
                commit-pinned repository intelligence, committee evaluations, and formal offers.
              </p>
            </div>

            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>Product</div>
              <div style={{ display: 'grid', gap: '8px', fontSize: '13px', color: 'var(--vh-ink-muted)' }}>
                <Link href="/dashboard">Command Dashboard</Link>
                <Link href="/candidates">Candidates Pipeline</Link>
                <Link href="/job-descriptions">Job Descriptions</Link>
                <Link href="/preview">Live Sandbox Tour</Link>
                <Link href="/interview-scheduling">Interview Scheduling</Link>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>AI &amp; Compare</div>
              <div style={{ display: 'grid', gap: '8px', fontSize: '13px', color: 'var(--vh-ink-muted)' }}>
                <Link href="/ai-evaluation">3-Agent Hiring Committee</Link>
                <Link href="/github-insights">GitHub Interrogation</Link>
                <Link href="/sourcing">HITL Outbound Sourcing</Link>
                <a href="#compare">Compare VectorHire</a>
                <Link href="/analytics">Talent Analytics</Link>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>Who It&apos;s For &amp; Company</div>
              <div style={{ display: 'grid', gap: '8px', fontSize: '13px', color: 'var(--vh-ink-muted)' }}>
                <span>Engineering Leaders</span>
                <span>Technical Recruiters</span>
                <span>Boutique Agencies</span>
                <a href="#about">About VectorHire</a>
                <Link href="/settings">Security &amp; Workspace Settings</Link>
              </div>
            </div>
          </div>

          <div
            style={{
              paddingTop: '24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ fontSize: '12px', color: 'var(--vh-ink-muted)' }}>
              © 2026 VectorHire · All rights reserved.
            </div>
            <AskAiBadges />
          </div>
        </div>
      </footer>

      {/* Floating AI Assistant Dock on bottom-right (Recruitly-inspired) */}
      <div
        style={{
          position: 'fixed',
          right: '20px',
          bottom: '20px',
          zIndex: 45,
          padding: '8px 12px',
          borderRadius: '14px',
          backgroundColor: 'var(--vh-surface)',
          border: '1px solid var(--vh-border)',
          boxShadow: '0 12px 30px rgba(17, 24, 39, 0.16)',
        }}
      >
        <AskAiBadges compact />
      </div>
    </div>
  );
}
