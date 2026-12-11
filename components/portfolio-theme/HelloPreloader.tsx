'use client';

import React, { useEffect, useState } from 'react';

const GREETINGS = [
  'Hello',
  'नमस्ते',
  'Hola',
  'Bonjour',
  'やあ',
  'Hallo',
  'Ciao',
  'Olá',
  'VectorHire',
];

interface HelloPreloaderProps {
  onComplete: () => void;
}

export function HelloPreloader({ onComplete }: HelloPreloaderProps) {
  const [index, setIndex] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (index < GREETINGS.length - 1) {
      const timer = setTimeout(
        () => setIndex((prev) => prev + 1),
        index === 0 ? 180 : 85
      );
      return () => clearTimeout(timer);
    }

    const exitTimer = setTimeout(() => {
      setExiting(true);
      const doneTimer = setTimeout(onComplete, 650);
      return () => clearTimeout(doneTimer);
    }, 220);

    return () => clearTimeout(exitTimer);
  }, [index, onComplete]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: '#000000',
        zIndex: 999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
        userSelect: 'none',
        transform: exiting ? 'translateY(-120%)' : 'translateY(0%)',
        transition: 'transform 0.75s cubic-bezier(0.76, 0, 0.24, 1)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '18px',
          zIndex: 2,
          opacity: exiting ? 0 : 1,
          transform: exiting ? 'translateY(-20px)' : 'translateY(0)',
          transition: 'opacity 0.3s ease, transform 0.3s ease',
        }}
      >
        <span
          style={{
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            boxShadow: '0 0 16px rgba(255, 255, 255, 0.95)',
            flexShrink: 0,
          }}
        />
        <h1
          className="font-condensed"
          style={{
            fontSize: '58px',
            fontWeight: 700,
            color: '#ffffff',
            letterSpacing: '-0.5px',
            margin: 0,
            textAlign: 'center',
            minWidth: '240px',
            textShadow: '0 0 25px rgba(255, 255, 255, 0.25)',
          }}
        >
          {GREETINGS[index]}
        </h1>
      </div>

      {/* Curved SVG bottom edge */}
      <svg
        viewBox="0 0 1000 160"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          width: '100%',
          height: '120px',
          pointerEvents: 'none',
        }}
      >
        <path d="M0 0 Q500 140 1000 0 L1000 0 L0 0 Z" fill="#000000" />
      </svg>
    </div>
  );
}
