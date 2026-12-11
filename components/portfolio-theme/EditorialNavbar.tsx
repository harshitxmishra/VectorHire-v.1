'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight16Regular,
  Dismiss20Regular,
  Navigation20Regular,
  WeatherMoon16Regular,
  WeatherSunny16Regular,
} from '@fluentui/react-icons';
import { useThemeMode } from '@/app/providers';

interface EditorialNavbarProps {
  onOpenDossier: () => void;
}

const MENU_ITEMS = [
  { number: '01', label: 'CORE MODULES', href: '#modules' },
  { number: '02', label: 'PLATFORM DOSSIER', href: '#about' },
  { number: '03', label: 'CAPABILITIES & PIPELINE', href: '#services' },
  { number: '04', label: 'RECRUITER WORKFLOW', href: '#workflow' },
  { number: '05', label: 'RUNTIME LAB & SIMULATOR', href: '#simulator' },
  { number: '06', label: 'TECH STACK & ACCESS', href: '#contact' },
];

export function EditorialNavbar({ onOpenDossier }: EditorialNavbarProps) {
  const { mode, setMode } = useThemeMode();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [clock, setClock] = useState('');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClock(
        `${now.toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })} UTC+5:30`
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  return (
    <>
      <header
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 40,
          transition: 'all 0.3s ease',
          backgroundColor: scrolled ? 'var(--bg-color)' : 'transparent',
          backdropFilter: scrolled ? 'blur(12px)' : 'none',
          borderBottom: scrolled ? '1px solid var(--border-color)' : '1px solid transparent',
          padding: scrolled ? '12px 0' : '20px 0',
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
          }}
        >
          <a
            href="#home"
            style={{ display: 'flex', alignItems: 'center', gap: '12px', textDecoration: 'none' }}
          >
            <div
              className="font-condensed"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '6px',
                backgroundColor: 'var(--text-color)',
                color: 'var(--bg-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '16px',
              }}
            >
              VH
            </div>
            <div>
              <div
                className="font-condensed"
                style={{
                  fontWeight: 700,
                  fontSize: '15px',
                  textTransform: 'uppercase',
                  letterSpacing: '-0.02em',
                  color: 'var(--text-color)',
                }}
              >
                VECTORHIRE
              </div>
              <div
                className="font-mono-editorial"
                style={{
                  fontSize: '9px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.16em',
                  color: 'var(--text-gray-color)',
                }}
              >
                REPOSITORY INTELLIGENCE
              </div>
            </div>
          </a>

          <div
            className="font-mono-editorial"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 14px',
              borderRadius: '9999px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--pill-bg)',
              fontSize: '11px',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--text-color)',
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '9999px',
                backgroundColor: '#10b981',
                animation: 'pulse-subtle 2s infinite',
              }}
            />
            <span>RUNTIME ONLINE // V1.0</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Link
              href="/dashboard"
              className="link-line font-mono-editorial"
              style={{
                fontSize: '12px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--text-color)',
              }}
            >
              OPEN WORKSPACE
            </Link>

            <button
              onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              style={{
                padding: '8px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {mode === 'dark' ? <WeatherSunny16Regular /> : <WeatherMoon16Regular />}
            </button>

            <button
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className="font-mono-editorial"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 14px',
                borderRadius: '9999px',
                border: '1px solid var(--text-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                fontSize: '12px',
                textTransform: 'uppercase',
                letterSpacing: '0.14em',
                cursor: 'pointer',
              }}
            >
              <Navigation20Regular />
              <span>MENU</span>
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            backgroundColor: 'var(--bg-color)',
            color: 'var(--text-color)',
            overflowY: 'auto',
            padding: '32px 48px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                className="font-condensed"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '4px',
                  backgroundColor: 'var(--text-color)',
                  color: 'var(--bg-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                }}
              >
                VH
              </div>
              <div>
                <div className="font-condensed" style={{ fontWeight: 700, fontSize: '16px' }}>
                  VECTORHIRE
                </div>
                <div
                  className="font-mono-editorial"
                  style={{ fontSize: '10px', color: 'var(--text-gray-color)' }}
                >
                  AI-NATIVE TECHNICAL RECRUITING
                </div>
              </div>
            </div>

            <div
              className="font-mono-editorial"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                border: '1px solid var(--border-color)',
                padding: '6px 14px',
                borderRadius: '9999px',
                backgroundColor: 'var(--pill-bg)',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '9999px',
                  backgroundColor: '#10b981',
                }}
              />
              <span style={{ color: 'var(--text-gray-color)' }}>LOCAL</span>
              <span>{clock}</span>
            </div>

            <button
              onClick={() => setMenuOpen(false)}
              className="font-mono-editorial"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                textTransform: 'uppercase',
                letterSpacing: '0.14em',
                padding: '8px 16px',
                borderRadius: '9999px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'transparent',
                color: 'var(--text-color)',
                cursor: 'pointer',
              }}
            >
              <span>CLOSE</span>
              <Dismiss20Regular />
            </button>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '16px', margin: '32px 0' }}>
            {MENU_ITEMS.map((item) => (
              <a
                key={item.number}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '24px',
                  textDecoration: 'none',
                }}
              >
                <span
                  className="font-mono-editorial"
                  style={{ fontSize: '13px', color: 'var(--text-gray-color)', letterSpacing: '0.12em' }}
                >
                  /{item.number}
                </span>
                <span
                  className="font-condensed"
                  style={{
                    fontSize: 'clamp(2.25rem, 6vw, 5.25rem)',
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    color: 'var(--text-color)',
                    lineHeight: 0.95,
                  }}
                >
                  {item.label}
                </span>
              </a>
            ))}
            <div style={{ display: 'flex', gap: '12px', paddingTop: '16px', flexWrap: 'wrap' }}>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDossier();
                }}
                className="font-mono-editorial"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 20px',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--text-color)',
                  color: 'var(--bg-color)',
                  fontSize: '12px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <span>OPEN 30-SECOND PLATFORM DOSSIER</span>
                <ArrowUpRight16Regular />
              </button>
              <Link
                href="/candidates"
                onClick={() => setMenuOpen(false)}
                className="font-mono-editorial"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 20px',
                  borderRadius: '9999px',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-color)',
                  fontSize: '12px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                }}
              >
                <span>ENTER CANDIDATES WORKSPACE</span>
                <ArrowUpRight16Regular />
              </Link>
            </div>
          </nav>

          <div
            className="font-mono-editorial"
            style={{
              paddingTop: '20px',
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
              fontSize: '12px',
              color: 'var(--text-gray-color)',
            }}
          >
            <div>NEXT.JS 16 // NESTJS 11 // SUPABASE // GEMINI // BULLMQ</div>
            <div>© 2026 VECTORHIRE · ALL RIGHTS RESERVED</div>
          </div>
        </div>
      )}
    </>
  );
}
