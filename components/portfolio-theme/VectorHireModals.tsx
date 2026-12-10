'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft16Regular,
  ArrowRight16Regular,
  ArrowUpRight16Regular,
  Dismiss20Regular,
} from '@fluentui/react-icons';
import { VectorHireModule } from './VectorHireData';

interface ModuleCaseStudyModalProps {
  module: VectorHireModule | null;
  allModules: VectorHireModule[];
  onClose: () => void;
  onSelectModule: (mod: VectorHireModule) => void;
}

export function ModuleCaseStudyModal({
  module,
  allModules,
  onClose,
  onSelectModule,
}: ModuleCaseStudyModalProps) {
  if (!module) return null;

  const currentIdx = allModules.findIndex((m) => m.id === module.id);
  const prevMod = allModules[(currentIdx - 1 + allModules.length) % allModules.length];
  const nextMod = allModules[(currentIdx + 1) % allModules.length];

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '860px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: 'var(--card-bg)',
          color: 'var(--text-color)',
          border: '1px solid var(--border-color)',
          borderRadius: '12px',
          padding: '28px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '16px',
            marginBottom: '20px',
            gap: '12px',
          }}
        >
          <div className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
            MODULE // {module.index} · {module.category}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              onClick={() => onSelectModule(prevMod)}
              className="font-mono-editorial"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              <ArrowLeft16Regular /> PREV
            </button>
            <button
              onClick={() => onSelectModule(nextMod)}
              className="font-mono-editorial"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              NEXT <ArrowRight16Regular />
            </button>
            <button
              onClick={onClose}
              aria-label="Close modal"
              style={{
                padding: '6px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                display: 'inline-flex',
                cursor: 'pointer',
              }}
            >
              <Dismiss20Regular />
            </button>
          </div>
        </div>

        <h2
          className="font-condensed"
          style={{
            fontSize: 'clamp(2rem, 4vw, 3rem)',
            fontWeight: 800,
            lineHeight: 0.95,
            marginBottom: '12px',
          }}
        >
          {module.title}
        </h2>
        <p
          className="font-mono-editorial"
          style={{ fontSize: '14px', lineHeight: 1.65, color: 'var(--text-gray-color)', marginBottom: '20px' }}
        >
          {module.summary}
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '12px',
            marginBottom: '24px',
          }}
        >
          {module.metrics.map((metric) => (
            <div
              key={metric}
              className="font-mono-editorial"
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--pill-bg)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              {metric}
            </div>
          ))}
        </div>

        <div style={{ marginBottom: '20px' }}>
          <div
            className="font-mono-editorial"
            style={{ fontSize: '11px', color: 'var(--text-gray-color)', marginBottom: '8px' }}
          >
            // EXECUTION PIPELINE
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {module.pipelineSteps.map((step, i) => (
              <div
                key={step}
                className="font-mono-editorial"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px 12px',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  fontSize: '12px',
                }}
              >
                <span style={{ color: 'var(--text-gray-color)', fontWeight: 700 }}>
                  0{i + 1}
                </span>
                <span>{step}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '24px' }}>
          <div
            className="font-mono-editorial"
            style={{ fontSize: '11px', color: 'var(--text-gray-color)', marginBottom: '8px' }}
          >
            // VERIFIED STACK & ARCHITECTURE
          </div>
          <p className="font-mono-editorial" style={{ fontSize: '12px', marginBottom: '12px' }}>
            {module.architectureNote}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {module.stack.map((tech) => (
              <span
                key={tech}
                className="font-mono-editorial"
                style={{
                  padding: '4px 10px',
                  borderRadius: '9999px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--pill-bg)',
                  fontSize: '11px',
                }}
              >
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <Link
            href={module.route}
            className="font-mono-editorial"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 18px',
              borderRadius: '9999px',
              backgroundColor: 'var(--text-color)',
              color: 'var(--bg-color)',
              fontSize: '12px',
              fontWeight: 600,
              textTransform: 'uppercase',
            }}
          >
            <span>OPEN MODULE IN VECTORHIRE</span>
            <ArrowUpRight16Regular />
          </Link>
        </div>
      </div>
    </div>
  );
}

interface PlatformDossierModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectModule: (mod: VectorHireModule) => void;
  modules: VectorHireModule[];
}

export function PlatformDossierModal({
  isOpen,
  onClose,
  onSelectModule,
  modules,
}: PlatformDossierModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: 'var(--card-bg)',
          color: 'var(--text-color)',
          border: '1px solid var(--border-color)',
          borderRadius: '12px',
          padding: '28px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '14px',
            marginBottom: '20px',
          }}
        >
          <span className="font-mono-editorial" style={{ fontSize: '12px', color: 'var(--text-gray-color)' }}>
            VH-2026 // 30-SECOND PLATFORM DOSSIER
          </span>
          <button
            onClick={onClose}
            aria-label="Close dossier"
            style={{
              padding: '6px',
              borderRadius: '9999px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent',
              color: 'var(--text-color)',
              cursor: 'pointer',
              display: 'inline-flex',
            }}
          >
            <Dismiss20Regular />
          </button>
        </div>

        <h2 className="font-condensed" style={{ fontSize: '36px', fontWeight: 800, marginBottom: '10px' }}>
          VECTORHIRE ARCHITECTURE BRIEF
        </h2>
        <p className="font-mono-editorial" style={{ fontSize: '13px', color: 'var(--text-gray-color)', marginBottom: '20px' }}>
          Full-stack AI recruitment platform combining Next.js 16, NestJS 11, Supabase PostgreSQL, Redis/BullMQ,
          and Gemini multi-agent evaluation.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '12px',
            marginBottom: '24px',
          }}
        >
          {[
            ['WORKERS', '6 BullMQ Queues'],
            ['AGENTS', '3-Agent Debate'],
            ['TESTS', '461 Verified'],
            ['WORKFLOW', '8-Stage Kanban'],
          ].map(([k, v]) => (
            <div
              key={k}
              style={{
                padding: '12px',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                backgroundColor: 'var(--pill-bg)',
              }}
            >
              <div className="font-mono-editorial" style={{ fontSize: '10px', color: 'var(--text-gray-color)' }}>
                {k}
              </div>
              <div className="font-condensed" style={{ fontSize: '20px', fontWeight: 700 }}>
                {v}
              </div>
            </div>
          ))}
        </div>

        <div className="font-mono-editorial" style={{ fontSize: '11px', color: 'var(--text-gray-color)', marginBottom: '10px' }}>
          // INSPECT CORE SUBSYSTEMS
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
          {modules.slice(0, 4).map((m) => (
            <button
              key={m.id}
              onClick={() => {
                onClose();
                onSelectModule(m);
              }}
              className="font-mono-editorial"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                fontSize: '12px',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>
                {m.index} // {m.title}
              </span>
              <ArrowUpRight16Regular />
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
          <Link
            href="/login"
            className="font-mono-editorial"
            style={{
              padding: '10px 18px',
              borderRadius: '9999px',
              border: '1px solid var(--border-color)',
              fontSize: '12px',
            }}
          >
            SIGN IN / DEMO
          </Link>
          <Link
            href="/candidates"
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
            LAUNCH CANDIDATES PIPELINE
          </Link>
        </div>
      </div>
    </div>
  );
}
