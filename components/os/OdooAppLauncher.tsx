'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight16Regular,
  Briefcase20Regular,
  CalendarAgenda20Regular,
  ChartMultiple20Regular,
  Code20Regular,
  DocumentText20Regular,
  Pause16Regular,
  People20Regular,
  PersonSearch20Regular,
  Play16Regular,
  Settings20Regular,
  ShieldCheckmark20Regular,
  Sparkle20Regular,
  TargetArrow20Regular,
  WindowAd20Regular,
} from '@fluentui/react-icons';
import { VECTORHIRE_APPS, type VectorHireAppMeta } from './VectorHireApps';

const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <WindowAd20Regular />,
  candidates: <People20Regular />,
  'job-descriptions': <DocumentText20Regular />,
  preview: <ShieldCheckmark20Regular />,
  'ai-evaluation': <Sparkle20Regular />,
  'github-insights': <Code20Regular />,
  sourcing: <PersonSearch20Regular />,
  assessments: <Briefcase20Regular />,
  'interview-scheduling': <CalendarAgenda20Regular />,
  'hiring-campaigns': <TargetArrow20Regular />,
  analytics: <ChartMultiple20Regular />,
  settings: <Settings20Regular />,
};

export function getAppIcon(id: string) {
  return ICON_MAP[id] ?? <WindowAd20Regular />;
}

/**
 * Odoo-inspired Interactive App Launcher Grid:
 * Clicking or hovering an app icon expands an animated workflow preview player
 * (simulating Odoo's expanding video demo card) and links straight into that app.
 */
export function OdooAppLauncher() {
  const [selectedApp, setSelectedApp] = useState<VectorHireAppMeta>(VECTORHIRE_APPS[0]);
  const [isPlaying, setIsPlaying] = useState(true);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % selectedApp.previewSteps.length);
    }, 2200);
    return () => clearInterval(timer);
  }, [isPlaying, selectedApp]);

  const handleSelect = (app: VectorHireAppMeta) => {
    setSelectedApp(app);
    setActiveStep(0);
    setIsPlaying(true);
  };

  return (
    <div style={{ display: 'grid', gap: '28px' }}>
      {/* Colorful Squircle App Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))',
          gap: '16px',
        }}
      >
        {VECTORHIRE_APPS.map((app) => {
          const active = selectedApp.id === app.id;
          return (
            <button
              key={app.id}
              type="button"
              onClick={() => handleSelect(app)}
              onMouseEnter={() => handleSelect(app)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '10px',
                padding: '16px 10px',
                borderRadius: '16px',
                border: active
                  ? `2px solid ${app.color}`
                  : '1px solid var(--vh-border, #e4e7ee)',
                backgroundColor: 'var(--vh-surface, #ffffff)',
                cursor: 'pointer',
                transform: active ? 'translateY(-4px) scale(1.03)' : 'translateY(0)',
                boxShadow: active
                  ? '0 14px 30px -10px rgba(17, 24, 39, 0.16)'
                  : '0 2px 6px rgba(17, 24, 39, 0.04)',
                transition: 'transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease',
              }}
            >
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '14px',
                  backgroundColor: app.bgTint,
                  color: app.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '24px',
                  transition: 'transform 0.22s ease',
                  transform: active ? 'scale(1.08)' : 'scale(1)',
                }}
              >
                {getAppIcon(app.id)}
              </div>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: active ? 700 : 600,
                  color: 'var(--vh-ink, #111827)',
                  textAlign: 'center',
                }}
              >
                {app.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Expanded Live Workflow Preview Player (Odoo-inspired Video/Demo Expansion) */}
      <div
        style={{
          borderRadius: '18px',
          border: '1px solid var(--vh-border, #e4e7ee)',
          backgroundColor: 'var(--vh-surface, #ffffff)',
          overflow: 'hidden',
          boxShadow: '0 20px 45px -18px rgba(17, 24, 39, 0.14)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        }}
      >
        {/* Left Details */}
        <div
          style={{
            padding: '28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '18px',
            borderRight: '1px solid var(--vh-border, #e4e7ee)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  backgroundColor: selectedApp.bgTint,
                  color: selectedApp.color,
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                }}
              >
                {selectedApp.badge}
              </span>
              <span style={{ fontSize: '12px', color: 'var(--vh-ink-muted, #4b5563)' }}>
                {selectedApp.previewMetric}
              </span>
            </div>

            <h3
              style={{
                fontSize: '28px',
                fontWeight: 800,
                margin: '0 0 8px 0',
                color: 'var(--vh-ink, #111827)',
              }}
            >
              VectorHire {selectedApp.label}
            </h3>
            <p
              style={{
                fontSize: '14px',
                lineHeight: 1.6,
                color: 'var(--vh-ink-muted, #4b5563)',
                margin: 0,
              }}
            >
              {selectedApp.shortDesc}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href={selectedApp.href}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                borderRadius: '10px',
                backgroundColor: selectedApp.color,
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <span>Open {selectedApp.label}</span>
              <ArrowRight16Regular />
            </Link>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid var(--vh-border, #e4e7ee)',
                backgroundColor: 'var(--vh-surface-muted, #f1f3f7)',
                color: 'var(--vh-ink, #111827)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isPlaying ? <Pause16Regular /> : <Play16Regular />}
              <span>{isPlaying ? 'Pause Preview' : 'Play Preview'}</span>
            </button>
          </div>
        </div>

        {/* Right Animated Interactive Screen Player */}
        <div
          style={{
            padding: '24px',
            backgroundColor: 'var(--vh-surface-muted, #f1f3f7)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          {/* Window Chrome */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#ef4444' }} />
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#f59e0b' }} />
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#10b981' }} />
            </div>
            <span
              className="font-mono-editorial"
              style={{ fontSize: '11px', color: 'var(--vh-ink-muted, #4b5563)' }}
            >
              vectorhire.os{selectedApp.href}
            </span>
          </div>

          {/* Animated Step Sequence */}
          <div style={{ display: 'grid', gap: '10px' }}>
            {selectedApp.previewSteps.map((step, idx) => {
              const current = activeStep === idx;
              return (
                <button
                  key={step}
                  type="button"
                  onClick={() => {
                    setActiveStep(idx);
                    setIsPlaying(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: current
                      ? `1.5px solid ${selectedApp.color}`
                      : '1px solid var(--vh-border, #e4e7ee)',
                    backgroundColor: 'var(--vh-surface, #ffffff)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    transform: current ? 'translateX(4px)' : 'none',
                    transition: 'all 0.25s ease',
                  }}
                >
                  <span
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '9999px',
                      backgroundColor: current ? selectedApp.color : 'var(--vh-surface-muted, #f1f3f7)',
                      color: current ? '#ffffff' : 'var(--vh-ink-muted, #4b5563)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '11px',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: current ? 600 : 400, color: 'var(--vh-ink, #111827)' }}>
                    {step}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Endpoint Footer Bar */}
          <div
            className="font-mono-editorial"
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              backgroundColor: 'var(--vh-surface, #ffffff)',
              border: '1px solid var(--vh-border, #e4e7ee)',
              fontSize: '11px',
              color: selectedApp.color,
              overflowX: 'auto',
            }}
          >
            $ {selectedApp.codeSnippet}
          </div>
        </div>
      </div>
    </div>
  );
}
