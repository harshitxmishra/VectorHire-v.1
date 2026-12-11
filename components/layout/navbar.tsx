'use client';

import React, { useState } from 'react';
import {
  Avatar,
  Button,
  Input,
  makeStyles,
  shorthands,
  tokens,
  Menu,
  MenuTrigger,
  MenuList,
  MenuItem,
  MenuPopover,
  MenuDivider,
  Caption1,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowUpRight16Regular,
  Dismiss12Regular,
  Dismiss20Regular,
  Navigation20Regular,
  SearchRegular,
  SignOut20Regular,
  Settings20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular,
} from '@fluentui/react-icons';
import { useThemeMode } from '@/app/providers';
import { useAuth } from '@/lib/context/auth-context';
import Link from 'next/link';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: '54px',
    maxHeight: '54px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingLeft: '24px',
    paddingRight: '24px',
    gap: '16px',
    position: 'sticky',
    top: 0,
    zIndex: 20,
    flexShrink: 0,
  },
  leftSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    flex: 1,
    minWidth: 0,
  },
  titleBlock: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    minWidth: 'fit-content',
  },
  pageTitle: {
    fontFamily: 'var(--font-condensed), "Sofia Sans Condensed", sans-serif',
    color: tokens.colorNeutralForeground1,
    fontSize: '20px',
    fontWeight: 800,
    letterSpacing: '0.01em',
    textTransform: 'uppercase',
  },
  metaBadge: {
    fontFamily: 'var(--font-mono), "Spline Sans Mono", monospace',
    fontSize: '10px',
    color: tokens.colorNeutralForeground3,
    backgroundColor: tokens.colorNeutralBackground4,
    paddingLeft: '10px',
    paddingRight: '10px',
    paddingTop: '3px',
    paddingBottom: '3px',
    borderRadius: '9999px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  searchContainer: {
    flex: 1,
    maxWidth: '420px',
    display: 'flex',
    alignItems: 'center',
  },
  searchInput: {
    width: '100%',
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
    fontSize: '13px',
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    ':focus-within': {
      ...shorthands.borderColor(tokens.colorBrandStroke1),
    },
  },
  searchShortcut: {
    fontSize: '10px',
    fontWeight: 600,
    color: tokens.colorNeutralForeground4,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingLeft: '4px',
    paddingRight: '4px',
    paddingTop: '1px',
    paddingBottom: '1px',
    borderRadius: tokens.borderRadiusSmall,
    marginRight: '2px',
  },
  rightSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  themeButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    width: '32px',
    height: '32px',
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    transition: `background-color ${tokens.durationFast}, color ${tokens.durationFast}, border-color ${tokens.durationFast}`,
    ':hover': {
      color: tokens.colorNeutralForeground1,
      ...shorthands.borderColor(tokens.colorNeutralStroke1),
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  profileTrigger: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    paddingLeft: '8px',
    paddingRight: '8px',
    paddingTop: '4px',
    paddingBottom: '4px',
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.border('1px', 'solid', 'transparent'),
    backgroundColor: 'transparent',
    cursor: 'pointer',
    transition: `background-color ${tokens.durationFast}`,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
  },
  profileText: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    lineHeight: '13px',
  },
  profileName: {
    fontSize: '12px',
    fontWeight: 600,
    color: tokens.colorNeutralForeground1,
  },
  profileRole: {
    fontSize: '10px',
    color: tokens.colorNeutralForeground3,
  },
  popoverCard: {
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: '200px',
  },
});

export function Navbar() {
  const styles = useStyles();
  const { mode, setMode } = useThemeMode();
  const { user, signOut, workspaceName } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const displayName = user?.name || 'Recruiting Admin';
  const displayRole = user?.role || 'Talent Operations';

  const overlayRoutes = [
    { number: '01', label: 'COMMAND DASHBOARD', href: '/dashboard' },
    { number: '02', label: 'CANDIDATES PIPELINE', href: '/candidates' },
    { number: '03', label: 'JOBS & MATCHING', href: '/job-descriptions' },
    { number: '04', label: 'AI EVALUATION & GITHUB', href: '/ai-evaluation' },
    { number: '05', label: 'OUTBOUND SOURCING', href: '/sourcing' },
    { number: '06', label: 'INTERVIEWS & ANALYTICS', href: '/interview-scheduling' },
    { number: '07', label: 'WORKSPACE SETTINGS', href: '/settings' },
  ];

  return (
    <>
    <nav className={styles.root}>
      <div className={styles.leftSection}>
        <div className={styles.titleBlock}>
          <span className={styles.pageTitle}>Talent Intelligence</span>
          <span className={styles.metaBadge}>{workspaceName || 'Live Workspace'}</span>
        </div>

        <div className={styles.searchContainer}>
          <Input
            className={styles.searchInput}
            contentBefore={<SearchRegular style={{ fontSize: '15px' }} />}
            placeholder="Search candidates, skills, campaigns..."
            value={searchValue}
            onChange={(e, data) => setSearchValue(data.value)}
            contentAfter={
              searchValue ? (
                <Button
                  appearance="transparent"
                  size="small"
                  icon={<Dismiss12Regular />}
                  onClick={() => setSearchValue('')}
                />
              ) : (
                <span className={styles.searchShortcut}>⌘K</span>
              )
            }
          />
        </div>
      </div>

      <div className={styles.rightSection}>
        <div
          className="font-mono-editorial"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 10px',
            borderRadius: '9999px',
            border: '1px solid var(--border-color)',
            backgroundColor: 'var(--pill-bg)',
            fontSize: '10px',
            letterSpacing: '0.08em',
            color: 'var(--text-color)',
          }}
        >
          <span
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '9999px',
              backgroundColor: '#10b981',
              animation: 'pulse-subtle 2s infinite',
            }}
          />
          <span>ONLINE</span>
        </div>

        <Tooltip content={mode === 'light' ? 'Switch to Dark mode' : 'Switch to Light mode'} relationship="label">
          <button
            className={styles.themeButton}
            aria-label="Toggle theme"
            onClick={() => setMode(mode === 'light' ? 'dark' : 'light')}
          >
            {mode === 'light' ? <WeatherMoon20Regular /> : <WeatherSunny20Regular />}
          </button>
        </Tooltip>

        <button
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation overlay"
          className="font-mono-editorial"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: '9999px',
            border: '1px solid var(--text-color)',
            backgroundColor: 'transparent',
            color: 'var(--text-color)',
            fontSize: '11px',
            letterSpacing: '0.12em',
            cursor: 'pointer',
          }}
        >
          <Navigation20Regular style={{ fontSize: '15px' }} />
          <span>MENU</span>
        </button>

        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <button className={styles.profileTrigger}>
              <Avatar name={displayName} size={28} color="brand" />
              <div className={styles.profileText}>
                <span className={styles.profileName}>{displayName}</span>
                <span className={styles.profileRole}>{displayRole}</span>
              </div>
            </button>
          </MenuTrigger>

          <MenuPopover>
            <div className={styles.popoverCard}>
              <span style={{ fontSize: '13px', fontWeight: 650, color: tokens.colorNeutralForeground1 }}>
                {displayName}
              </span>
              <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                {user?.email || 'admin@vectorhire.ai'}
              </Caption1>
            </div>
            <MenuDivider />
            <MenuList>
              <Link href="/settings" style={{ textDecoration: 'none', color: 'inherit' }}>
                <MenuItem icon={<Settings20Regular />}>Workspace Settings & APIs</MenuItem>
              </Link>
              <MenuItem
                icon={mode === 'light' ? <WeatherMoon20Regular /> : <WeatherSunny20Regular />}
                onClick={() => setMode(mode === 'light' ? 'dark' : 'light')}
              >
                Switch to {mode === 'light' ? 'Dark' : 'Light'} Mode
              </MenuItem>
              <MenuDivider />
              <MenuItem icon={<SignOut20Regular />} onClick={() => signOut()}>
                Sign Out
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </nav>

    {menuOpen && (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: 'var(--bg-color)',
          color: 'var(--text-color)',
          overflowY: 'auto',
          padding: '28px 44px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              className="font-condensed"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '6px',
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
              <div className="font-condensed" style={{ fontWeight: 800, fontSize: '18px' }}>
                VECTORHIRE
              </div>
              <div className="font-mono-editorial" style={{ fontSize: '10px', color: 'var(--text-gray-color)' }}>
                {workspaceName || 'LIVE WORKSPACE'}
              </div>
            </div>
          </div>

          <button
            onClick={() => setMenuOpen(false)}
            className="font-mono-editorial"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              letterSpacing: '0.12em',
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

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '24px 0' }}>
          {overlayRoutes.map((item) => (
            <Link
              key={item.number}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: '20px',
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
                  fontSize: 'clamp(2rem, 5vw, 4.25rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-color)',
                  lineHeight: 0.95,
                }}
              >
                {item.label}
              </span>
              <ArrowUpRight16Regular style={{ color: 'var(--text-gray-color)' }} />
            </Link>
          ))}
        </nav>

        <div
          className="font-mono-editorial"
          style={{
            paddingTop: '16px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '11px',
            color: 'var(--text-gray-color)',
          }}
        >
          <span>{displayName.toUpperCase()} // {displayRole.toUpperCase()}</span>
          <span>VECTORHIRE TALENT INTELLIGENCE</span>
        </div>
      </div>
    )}
    </>
  );
}
