'use client';

import React from 'react';

interface SplitVLogoProps {
  size?: number;
  className?: string;
}

/**
 * VectorHire Split-V Mark
 * Precision V separated into two interlocking halves:
 * Left stroke in Electric Indigo (#3B5BDB), Right wing in Technical Cyan (#06B6D4 / #22D3EE).
 */
export function SplitVLogo({ size = 34, className }: SplitVLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="10"
        fill="var(--vh-surface, #121620)"
        stroke="var(--vh-border, #232a3b)"
        strokeWidth="1.5"
      />
      {/* Left split half of V — Electric Indigo */}
      <path
        d="M9.5 10.5H15.8L20.2 24.8L17.4 30.5L9.5 10.5Z"
        fill="#3B5BDB"
      />
      {/* Right split half of V — Technical Cyan */}
      <path
        d="M24.2 10.5H30.5L22.3 30.5H19.4L24.2 10.5Z"
        fill="#22D3EE"
      />
    </svg>
  );
}
