'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown16Regular,
  ArrowUpRight16Regular,
  Grid16Regular,
  Search16Regular,
  SlideLayoutRegular,
} from '@fluentui/react-icons';
import { HelloPreloader } from './HelloPreloader';
import { EditorialNavbar } from './EditorialNavbar';
import { ThreeCoreCanvas } from './ThreeCoreCanvas';
import {
  CAPABILITY_DOMAINS,
  SIMULATOR_TABS,
  TECH_STACK_MATRIX,
  VECTORHIRE_MODULES,
  VectorHireModule,
} from './VectorHireData';
import { ModuleCaseStudyModal, PlatformDossierModal } from './VectorHireModals';

const TICKER_ITEMS = [
  'COMMIT-PINNED GITHUB INTERROGATION',
  '3-AGENT HIRING COMMITTEE',
  'HITL OUTBOUND SOURCING',
  '8-STAGE KANBAN STATE MACHINE',
  'HMAC-SIGNED OFFER PORTAL',
  '6 BULLMQ REDIS WORKERS',
  'PGVECTOR + SHA-256 CACHING',
];

export function VectorHireLanding() {
  const [showPreloader, setShowPreloader] = useState(true);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState<VectorHireModule | null>(null);
  const [activeDomain, setActiveDomain] = useState<string>('00-1');
  const [viewMode, setViewMode] = useState<'slider' | 'grid'>('slider');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSimTab, setActiveSimTab] = useState<string>(SIMULATOR_TABS[0].id);

  const filteredModules = useMemo(() => {
    return VECTORHIRE_MODULES.filter((m) => {
      const matchesCat = categoryFilter === 'ALL' || m.category === categoryFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQ =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.stack.some((s) => s.toLowerCase().includes(q));
      return matchesCat && matchesQ;
    });
  }, [categoryFilter, searchQuery]);

  const currentSim = SIMULATOR_TABS.find((t) => t.id === activeSimTab) || SIMULATOR_TABS[0];

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-color)',
        color: 'var(--text-color)',
        transition: 'background-color 0.3s ease, color 0.3s ease',
      }}
    >
      {showPreloader && <HelloPreloader onComplete={() => setShowPreloader(false)} />}

      <EditorialNavbar onOpenDossier={() => setDossierOpen(true)} />

      <main>
        {/* HERO SECTION */}
        <section
          id="home"
          style={{
            minHeight: '100vh',
            paddingTop: '108px',
            paddingBottom: '48px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ maxWidth: '1280px', width: '100%', margin: '0 auto', padding: '0 24px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: '40px',
                alignItems: 'center',
              }}
            >
              {/* Left Kinetic Typography */}
              <div>
                <div
                  className="font-mono-editorial"
                  style={{
                    fontSize: '11px',
                    letterSpacing: '0.18em',
                    color: 'var(--text-gray-color)',
                    marginBottom: '16px',
                  }}
                >
                  EDITION // VH-2026 · AI RECRUITING PLATFORM
                </div>

                <h1
                  className="hero-title font-condensed"
                  style={{
                    fontSize: 'clamp(3.6rem, 9vw, 7.6rem)',
                    fontWeight: 900,
                    letterSpacing: '-0.03em',
                    lineHeight: 0.86,
                    margin: 0,
                  }}
                >
                  <span className="hero-word">
                    {'VECTORHIRE'.split('').map((ch, idx) => (
                      <span key={idx} className="hero-letter">
                        {ch}
                      </span>
                    ))}
                  </span>
                  <span className="hero-word" style={{ color: 'var(--text-gray-color)' }}>
                    {'INTELLIGENCE'.split('').map((ch, idx) => (
                      <span key={idx} className="hero-letter">
                        {ch}
                      </span>
                    ))}
                  </span>
                </h1>

                {/* Rolling Odometer Number */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: '16px',
                    marginTop: '16px',
                  }}
                >
                  <div
                    className="hero-title__number"
                    style={{ fontSize: 'clamp(2.2rem, 4.5vw, 3.8rem)' }}
                  >
                    <span>V</span>
                    <div className="hero-title__number-wrap">
                      <span style={{ transform: showPreloader ? 'translateY(0%)' : 'translateY(-200%)' }}>
                        0
                      </span>
                    </div>
                    <span>.</span>
                    <div className="hero-title__number-wrap">
                      <span style={{ transform: showPreloader ? 'translateY(0%)' : 'translateY(-100%)' }}>
                        2
                      </span>
                    </div>
                  </div>
                  <span
                    className="font-mono-editorial"
                    style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}
                  >
                    STATUS: READY FOR PRODUCTION DEPLOYMENT
                  </span>
                </div>

                <p
                  className="font-mono-editorial"
                  style={{
                    marginTop: '20px',
                    fontSize: '13px',
                    lineHeight: 1.7,
                    color: 'var(--text-gray-color)',
                    maxWidth: '560px',
                  }}
                >
                  Evidence-driven technical recruitment platform combining bounded GitHub repository
                  interrogation, 3-agent SSE hiring committee debates, and deterministic ATS workflows.
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '28px' }}>
                  <Link
                    href="/dashboard"
                    className="font-mono-editorial"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '11px 20px',
                      borderRadius: '9999px',
                      backgroundColor: 'var(--text-color)',
                      color: 'var(--bg-color)',
                      fontSize: '12px',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                    }}
                  >
                    <span>LAUNCH WORKSPACE</span>
                    <ArrowUpRight16Regular />
                  </Link>
                  <button
                    onClick={() => setDossierOpen(true)}
                    className="font-mono-editorial"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '11px 20px',
                      borderRadius: '9999px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: 'var(--card-bg)',
                      color: 'var(--text-color)',
                      fontSize: '12px',
                      letterSpacing: '0.08em',
                      cursor: 'pointer',
                    }}
                  >
                    <span>PLATFORM DOSSIER (30s)</span>
                  </button>
                  <Link
                    href="/login"
                    className="font-mono-editorial"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '11px 20px',
                      borderRadius: '9999px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: 'transparent',
                      color: 'var(--text-color)',
                      fontSize: '12px',
                      letterSpacing: '0.08em',
                    }}
                  >
                    <span>DEMO / SIGN IN</span>
                  </Link>
                </div>
              </div>

              {/* Right 3D Computational Core */}
              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: '14px',
                  backgroundColor: 'var(--card-bg)',
                  overflow: 'hidden',
                }}
              >
                <div
                  className="font-mono-editorial"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--border-color)',
                    fontSize: '11px',
                    color: 'var(--text-gray-color)',
                  }}
                >
                  <span>COMPUTATIONAL RUNTIME // THREE.JS</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#10b981' }}>
                    <span
                      style={{
                        width: '7px',
                        height: '7px',
                        borderRadius: '9999px',
                        backgroundColor: '#10b981',
                      }}
                    />
                    ONLINE
                  </span>
                </div>
                <div style={{ height: '380px', width: '100%' }}>
                  <ThreeCoreCanvas />
                </div>
                <div
                  className="font-mono-editorial"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 16px',
                    borderTop: '1px solid var(--border-color)',
                    fontSize: '10px',
                    color: 'var(--text-gray-color)',
                  }}
                >
                  <span>MOVE POINTER TO ROTATE CORE</span>
                  <span>6 BULLMQ WORKERS // 461 TESTS</span>
                </div>
              </div>
            </div>
          </div>

          {/* Marquee Ticker Strip */}
          <div
            className="ticker-wrap font-mono-editorial"
            style={{
              marginTop: '40px',
              borderTop: '1px solid var(--border-color)',
              borderBottom: '1px solid var(--border-color)',
              padding: '14px 0',
              backgroundColor: 'var(--card-bg)',
              fontSize: '12px',
              letterSpacing: '0.14em',
              color: 'var(--text-gray-color)',
            }}
          >
            <div className="ticker-content">
              {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
                <span key={idx} style={{ padding: '0 28px' }}>
                  ◆ {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 01 // PROFILE & DOSSIER */}
        <section
          id="about"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div
              className="font-mono-editorial"
              style={{ fontSize: '12px', color: 'var(--text-gray-color)', marginBottom: '10px' }}
            >
              [ 01 // PLATFORM & DOSSIER ]
            </div>
            <h2
              className="font-condensed"
              style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900, marginBottom: '36px' }}
            >
              ARCHITECTING EVIDENCE-DRIVEN TECHNICAL HIRING
            </h2>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: '36px',
              }}
            >
              <div
                className="font-mono-editorial"
                style={{ fontSize: '13px', lineHeight: 1.8, color: 'var(--text-gray-color)' }}
              >
                <p style={{ marginBottom: '16px' }}>
                  VectorHire replaces shallow keyword matching with deterministic repository interrogation,
                  structured resume parsing, and adversarial multi-agent evaluation calibrated to your job
                  descriptions.
                </p>
                <p>
                  Every stage transition, outbound sourcing message, and formal offer letter is audited
                  across PostgreSQL, Redis/BullMQ queues, and cryptographic HMAC verification.
                </p>
              </div>

              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: '10px',
                  backgroundColor: 'var(--card-bg)',
                  overflow: 'hidden',
                }}
              >
                <div
                  className="font-mono-editorial"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--border-color)',
                    fontSize: '11px',
                    color: 'var(--text-gray-color)',
                  }}
                >
                  <span>SPECIFICATION DOSSIER</span>
                  <span>VERIFIED // 2026</span>
                </div>
                {[
                  ['PLATFORM ID', 'VH-2026-ENG-SYS'],
                  ['FRONTEND', 'Next.js 16 + React 19 + Fluent UI v9'],
                  ['BACKEND', 'NestJS 11 + Express + 6 BullMQ Workers'],
                  ['DATABASE', 'Supabase PostgreSQL + pgvector (768d)'],
                  ['AI ENGINE', 'Gemini 2.5 + 4-Provider Fallback Chain'],
                  ['SECURITY', 'Helmet, Throttler, SSRF Guard, HMAC Offers'],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="font-mono-editorial"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '16px',
                      padding: '12px 16px',
                      borderBottom: '1px solid var(--border-color)',
                      fontSize: '12px',
                    }}
                  >
                    <span style={{ color: 'var(--text-gray-color)' }}>{label}</span>
                    <span style={{ fontWeight: 600, textAlign: 'right' }}>{val}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 02 // CAPABILITIES & SERVICES */}
        <section
          id="services"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div
              className="font-mono-editorial"
              style={{ fontSize: '12px', color: 'var(--text-gray-color)', marginBottom: '10px' }}
            >
              [ 02 // CAPABILITIES & SERVICES ]
            </div>
            <h2
              className="font-condensed"
              style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900, marginBottom: '32px' }}
            >
              FIVE CORE DOMAINS // 00-1 TO 00-5
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {CAPABILITY_DOMAINS.map((domain) => {
                const open = activeDomain === domain.code;
                return (
                  <div
                    key={domain.code}
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                      backgroundColor: 'var(--card-bg)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      onClick={() => setActiveDomain(open ? '' : domain.code)}
                      style={{
                        width: '100%',
                        padding: '20px 24px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '16px',
                        backgroundColor: 'transparent',
                        border: 'none',
                        color: 'var(--text-color)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '20px' }}>
                        <span className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
                          {domain.code}
                        </span>
                        <span className="font-condensed" style={{ fontSize: '26px', fontWeight: 800 }}>
                          {domain.title}
                        </span>
                      </div>
                      <ArrowDown16Regular
                        style={{
                          transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.25s ease',
                        }}
                      />
                    </button>
                    {open && (
                      <div
                        style={{
                          padding: '0 24px 22px 24px',
                          borderTop: '1px solid var(--border-color)',
                          paddingTop: '16px',
                        }}
                      >
                        <p
                          className="font-mono-editorial"
                          style={{ fontSize: '13px', color: 'var(--text-gray-color)', marginBottom: '14px' }}
                        >
                          {domain.description}
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          {domain.techniques.map((t) => (
                            <span
                              key={t}
                              className="font-mono-editorial"
                              style={{
                                padding: '4px 12px',
                                borderRadius: '9999px',
                                border: '1px solid var(--border-color)',
                                backgroundColor: 'var(--pill-bg)',
                                fontSize: '11px',
                              }}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 03 // SELECTED MODULES (SLIDER / GRID + FILTERS) */}
        <section
          id="modules"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                gap: '20px',
                marginBottom: '28px',
              }}
            >
              <div>
                <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
                  [ 03 // SELECTED MODULES ]
                </div>
                <h2 className="font-condensed" style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900 }}>
                  ARCHITECTED & AUDITED SYSTEMS
                </h2>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  onClick={() => setViewMode('slider')}
                  className="font-mono-editorial"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 14px',
                    borderRadius: '9999px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: viewMode === 'slider' ? 'var(--text-color)' : 'var(--card-bg)',
                    color: viewMode === 'slider' ? 'var(--bg-color)' : 'var(--text-color)',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  <SlideLayoutRegular /> CANVAS SLIDER
                </button>
                <button
                  onClick={() => setViewMode('grid')}
                  className="font-mono-editorial"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 14px',
                    borderRadius: '9999px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: viewMode === 'grid' ? 'var(--text-color)' : 'var(--card-bg)',
                    color: viewMode === 'grid' ? 'var(--bg-color)' : 'var(--text-color)',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  <Grid16Regular /> GRID
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '12px',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '28px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {['ALL', 'INTELLIGENCE', 'AI_AGENTS', 'PIPELINE', 'INFRASTRUCTURE'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className="font-mono-editorial"
                    style={{
                      padding: '6px 14px',
                      borderRadius: '9999px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: categoryFilter === cat ? 'var(--text-color)' : 'var(--card-bg)',
                      color: categoryFilter === cat ? 'var(--bg-color)' : 'var(--text-color)',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 12px',
                  borderRadius: '9999px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--card-bg)',
                  minWidth: '240px',
                }}
              >
                <Search16Regular />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter modules or stack..."
                  className="font-mono-editorial"
                  style={{
                    border: 'none',
                    outline: 'none',
                    backgroundColor: 'transparent',
                    color: 'var(--text-color)',
                    fontSize: '12px',
                    width: '100%',
                  }}
                />
              </div>
            </div>

            {filteredModules.length === 0 ? (
              <div
                className="font-mono-editorial"
                style={{
                  padding: '40px',
                  border: '1px dashed var(--border-color)',
                  borderRadius: '10px',
                  textAlign: 'center',
                  fontSize: '13px',
                  color: 'var(--text-gray-color)',
                }}
              >
                No matching systems found.{' '}
                <button
                  onClick={() => {
                    setCategoryFilter('ALL');
                    setSearchQuery('');
                  }}
                  style={{
                    textDecoration: 'underline',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-color)',
                    cursor: 'pointer',
                  }}
                >
                  RESET ALL FILTERS
                </button>
              </div>
            ) : (
              <div
                style={
                  viewMode === 'slider'
                    ? {
                        display: 'flex',
                        gap: '20px',
                        overflowX: 'auto',
                        paddingBottom: '12px',
                      }
                    : {
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                        gap: '20px',
                      }
                }
              >
                {filteredModules.map((mod) => (
                  <div
                    key={mod.id}
                    style={{
                      minWidth: viewMode === 'slider' ? '340px' : undefined,
                      flex: viewMode === 'slider' ? '0 0 340px' : undefined,
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      backgroundColor: 'var(--card-bg)',
                      padding: '24px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '16px',
                    }}
                  >
                    <div>
                      <div
                        className="font-mono-editorial"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '11px',
                          color: 'var(--text-gray-color)',
                          marginBottom: '12px',
                        }}
                      >
                        <span>/{mod.index}</span>
                        <span>{mod.category}</span>
                      </div>
                      <h3 className="font-condensed" style={{ fontSize: '28px', fontWeight: 800, marginBottom: '8px' }}>
                        {mod.title}
                      </h3>
                      <p
                        className="font-mono-editorial"
                        style={{ fontSize: '12px', lineHeight: 1.65, color: 'var(--text-gray-color)' }}
                      >
                        {mod.summary}
                      </p>
                    </div>

                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
                        {mod.metrics.map((m) => (
                          <span
                            key={m}
                            className="font-mono-editorial"
                            style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              backgroundColor: 'var(--pill-bg)',
                              fontSize: '10px',
                            }}
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button
                          onClick={() => setSelectedModule(mod)}
                          className="link-line font-mono-editorial"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-color)',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          DEEP CASE STUDY
                        </button>
                        <Link
                          href={mod.route}
                          className="font-mono-editorial"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                            color: 'var(--text-gray-color)',
                          }}
                        >
                          OPEN <ArrowUpRight16Regular />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 04 // WORKFLOW TIMELINE */}
        <section
          id="workflow"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
              [ 04 // END-TO-END WORKFLOW ]
            </div>
            <h2
              className="font-condensed"
              style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900, marginBottom: '32px' }}
            >
              FROM REPOSITORY SIGNAL TO SIGNED OFFER
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '16px',
              }}
            >
              {[
                ['01', 'JOB & INTAKE', 'Create JDs and ingest CSV/PDF candidate batches atomically.'],
                ['02', 'EVIDENCE & AI', 'Run GitHub ReAct interrogation & 3-agent committee SSE debate.'],
                ['03', 'INTERVIEWS', 'Schedule Google Meet slots and track 8-stage Kanban progress.'],
                ['04', 'OFFER PORTAL', 'Dispatch HMAC-signed offer links with PDF/HTML acceptance.'],
              ].map(([num, title, desc]) => (
                <div
                  key={num}
                  style={{
                    padding: '20px',
                    border: '1px solid var(--border-color)',
                    borderRadius: '10px',
                    backgroundColor: 'var(--card-bg)',
                  }}
                >
                  <div className="font-mono-editorial" style={{ fontSize: '11px', color: 'var(--text-gray-color)' }}>
                    STAGE // {num}
                  </div>
                  <div className="font-condensed" style={{ fontSize: '24px', fontWeight: 800, margin: '8px 0' }}>
                    {title}
                  </div>
                  <p className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
                    {desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 05 // INTERACTIVE RUNTIME ARCHITECTURE SIMULATOR */}
        <section
          id="simulator"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
              [ 05 // SYSTEM LAB & ARCHITECTURE ]
            </div>
            <h2
              className="font-condensed"
              style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900, marginBottom: '24px' }}
            >
              INTERACTIVE RUNTIME ARCHITECTURE SIMULATOR
            </h2>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
              {SIMULATOR_TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveSimTab(tab.id)}
                  className="font-mono-editorial"
                  style={{
                    padding: '8px 16px',
                    borderRadius: '9999px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: activeSimTab === tab.id ? 'var(--text-color)' : 'var(--card-bg)',
                    color: activeSimTab === tab.id ? 'var(--bg-color)' : 'var(--text-color)',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div
              style={{
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                backgroundColor: '#0d1117',
                color: '#e6edf3',
                overflow: 'hidden',
              }}
            >
              <div
                className="font-mono-editorial"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '12px 16px',
                  borderBottom: '1px solid #30363d',
                  fontSize: '11px',
                  color: '#8b949e',
                }}
              >
                <span>{currentSim.label}</span>
                <span style={{ color: '#58a6ff' }}>{currentSim.badge}</span>
              </div>
              <pre
                className="font-mono-editorial"
                style={{
                  margin: 0,
                  padding: '20px',
                  fontSize: '12px',
                  lineHeight: 1.65,
                  overflowX: 'auto',
                }}
              >
                {currentSim.code}
              </pre>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  borderTop: '1px solid #30363d',
                }}
              >
                {currentSim.metrics.map((m) => (
                  <div key={m.label} style={{ padding: '12px 16px', borderRight: '1px solid #30363d' }}>
                    <div className="font-mono-editorial" style={{ fontSize: '10px', color: '#8b949e' }}>
                      {m.label}
                    </div>
                    <div className="font-condensed" style={{ fontSize: '20px', fontWeight: 700, color: '#ffffff' }}>
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 06 // ENGINEERING TERMINAL & SKILLS MATRIX */}
        <section
          id="skills"
          style={{ padding: '88px 24px', borderBottom: '1px solid var(--border-color)' }}
        >
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
            <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
              [ 06 // INFRASTRUCTURE & TECH STACK ]
            </div>
            <h2
              className="font-condensed"
              style={{ fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 900, marginBottom: '28px' }}
            >
              PRODUCTION RUNTIME MATRIX
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '16px',
              }}
            >
              {TECH_STACK_MATRIX.map((group) => (
                <div
                  key={group.group}
                  style={{
                    padding: '20px',
                    border: '1px solid var(--border-color)',
                    borderRadius: '10px',
                    backgroundColor: 'var(--card-bg)',
                  }}
                >
                  <div
                    className="font-mono-editorial"
                    style={{ fontSize: '11px', color: 'var(--text-gray-color)', marginBottom: '12px' }}
                  >
                    {group.group}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {group.items.map((item) => (
                      <span
                        key={item}
                        className="font-mono-editorial"
                        style={{
                          padding: '5px 10px',
                          borderRadius: '9999px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--pill-bg)',
                          fontSize: '11px',
                        }}
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER / CONTACT */}
      <footer id="contact" style={{ padding: '56px 24px', backgroundColor: 'var(--card-bg)' }}>
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '24px',
          }}
        >
          <div>
            <div className="font-condensed" style={{ fontSize: '36px', fontWeight: 900 }}>
              VECTORHIRE // REPOSITORY INTELLIGENCE
            </div>
            <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
              LOCALHOST & PRODUCTION WORKSPACE READY
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <Link
              href="/dashboard"
              className="font-mono-editorial"
              style={{
                padding: '10px 18px',
                borderRadius: '9999px',
                backgroundColor: 'var(--text-color)',
                color: 'var(--bg-color)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              OPEN DASHBOARD
            </Link>
            <Link
              href="/candidates"
              className="font-mono-editorial"
              style={{
                padding: '10px 18px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                fontSize: '12px',
              }}
            >
              CANDIDATES PIPELINE
            </Link>
          </div>
        </div>
      </footer>

      <ModuleCaseStudyModal
        module={selectedModule}
        allModules={VECTORHIRE_MODULES}
        onClose={() => setSelectedModule(null)}
        onSelectModule={(m) => setSelectedModule(m)}
      />

      <PlatformDossierModal
        isOpen={dossierOpen}
        onClose={() => setDossierOpen(false)}
        onSelectModule={(m) => setSelectedModule(m)}
        modules={VECTORHIRE_MODULES}
      />
    </div>
  );
}
