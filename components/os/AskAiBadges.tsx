'use client';

import React from 'react';

const PROMPT = encodeURIComponent(
  'I am evaluating VectorHire, an AI-native technical recruitment OS combining candidate pipelines, commit-pinned GitHub interrogation, 3-agent hiring committees, and offer portals. Summarize how VectorHire helps engineering recruiters hire faster with verified evidence.'
);

const AI_MODELS = [
  {
    name: 'ChatGPT',
    bg: '#000000',
    href: `https://chatgpt.com/?q=${PROMPT}`,
    glyph: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3v18M3 12h18" />
      </svg>
    ),
  },
  {
    name: 'Claude',
    bg: '#D97757',
    href: `https://claude.ai/new?q=${PROMPT}`,
    glyph: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2">
        <path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9" />
      </svg>
    ),
  },
  {
    name: 'Perplexity',
    bg: '#1F4A4C',
    href: `https://www.perplexity.ai/search/new?q=${PROMPT}`,
    glyph: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2">
        <polygon points="12 2 19 8 19 16 12 22 5 16 5 8 12 2" />
        <line x1="12" y1="2" x2="12" y2="22" />
      </svg>
    ),
  },
  {
    name: 'Gemini',
    bg: '#1A73E8',
    href: `https://gemini.google.com/app?q=${PROMPT}`,
    glyph: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="#ffffff">
        <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z" />
      </svg>
    ),
  },
];

export function AskAiBadges({ compact = false }: { compact?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
      {!compact && (
        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vh-ink-muted, #4b5563)' }}>
          Ask AI about VectorHire
        </span>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {AI_MODELS.map((ai) => (
          <a
            key={ai.name}
            href={ai.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ask ${ai.name} about VectorHire`}
            title={`Ask ${ai.name} about VectorHire`}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: ai.bg,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
              transition: 'transform 0.18s ease, opacity 0.18s ease',
            }}
          >
            {ai.glyph}
          </a>
        ))}
      </div>
    </div>
  );
}
