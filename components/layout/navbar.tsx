'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  Dismiss12Regular,
  Dismiss20Regular,
  Grid20Regular,
  SearchRegular,
  SignOut20Regular,
  Settings20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular,
} from '@fluentui/react-icons';
import { useThemeMode } from '@/app/providers';
import { useAuth } from '@/lib/context/auth-context';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SplitVLogo } from '@/components/os/SplitVLogo';
import { VECTORHIRE_APPS } from '@/components/os/VectorHireApps';
import { getAppIcon } from '@/components/os/OdooAppLauncher';
import { AskAiBadges } from '@/components/os/AskAiBadges';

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
  const pathname = usePathname();
  const router = useRouter();
  const { mode, setMode } = useThemeMode();
  const { user, signOut, workspaceName } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const displayName = user?.name || 'Recruiting Admin';
  const displayRole = user?.role || 'Talent Operations';
  const activeApp = VECTORHIRE_APPS.find(
    (app) => pathname === app.href || (app.href !== '/dashboard' && pathname.startsWith(app.href))
  );
  const matchingApps = searchValue.trim()
    ? VECTORHIRE_APPS.filter(
        (a) =>
          a.label.toLowerCase().includes(searchValue.trim().toLowerCase()) ||
          a.shortDesc.toLowerCase().includes(searchValue.trim().toLowerCase())
      )
    : [];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
    <nav className={styles.root}>
      <div className={styles.leftSection}>
        <div className={styles.titleBlock}>
          <span className={styles.pageTitle}>{activeApp?.label || 'VectorHire OS'}</span>
          <span className={styles.metaBadge}>{workspaceName || 'Live Workspace'}</span>
        </div>

        <div className={styles.searchContainer} style={{ position: 'relative' }}>
          <Input
            ref={searchRef}
            className={styles.searchInput}
            contentBefore={<SearchRegular style={{ fontSize: '15px' }} />}
            placeholder="Jump to OS app (Candidates, Evidence, Sourcing)..."
            value={searchValue}
            onChange={(_, data) => setSearchValue(data.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matchingApps.length > 0) {
                router.push(matchingApps[0].href);
                setSearchValue('');
              }
            }}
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
          {matchingApps.length > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                left: 0,
                right: 0,
                zIndex: 50,
                backgroundColor: 'var(--vh-surface)',
                border: '1px solid var(--vh-border)',
                borderRadius: '12px',
                boxShadow: '0 16px 32px rgba(0,0,0,0.16)',
                padding: '6px',
                display: 'grid',
                gap: '4px',
              }}
            >
              {matchingApps.slice(0, 6).map((app) => (
                <Link
                  key={app.id}
                  href={app.href}
                  onClick={() => setSearchValue('')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--vh-ink)',
                  }}
                >
                  <span style={{ color: app.color, display: 'inline-flex' }}>{getAppIcon(app.id)}</span>
                  <span style={{ fontWeight: 700 }}>{app.label}</span>
                  <span style={{ color: 'var(--vh-ink-muted)', fontSize: '11px' }}>{app.badge}</span>
                </Link>
              ))}
            </div>
          )}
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
            border: '1px solid var(--vh-border)',
            backgroundColor: 'var(--vh-surface-muted)',
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: 'var(--vh-ink)',
          }}
        >
          <span
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '9999px',
              backgroundColor: 'var(--vh-secondary)',
              animation: 'pulse-subtle 2s infinite',
            }}
          />
          <span>OS ONLINE</span>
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
          aria-label="Open VectorHire OS App Launcher"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '10px',
            border: '1px solid var(--vh-primary)',
            backgroundColor: 'var(--vh-primary)',
            color: '#ffffff',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Grid20Regular style={{ fontSize: '15px' }} />
          <span>APPS</span>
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
          backgroundColor: 'var(--vh-bg)',
          color: 'var(--vh-ink)',
          overflowY: 'auto',
          padding: '28px 40px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--vh-border)',
            paddingBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <SplitVLogo size={34} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '18px' }}>VectorHire OS</div>
              <div className="font-mono-editorial" style={{ fontSize: '10px', color: 'var(--vh-ink-muted)' }}>
                {workspaceName || 'LIVE WORKSPACE'}
              </div>
            </div>
          </div>

          <button
            onClick={() => setMenuOpen(false)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: 700,
              padding: '8px 16px',
              borderRadius: '10px',
              border: '1px solid var(--vh-border)',
              backgroundColor: 'var(--vh-surface)',
              color: 'var(--vh-ink)',
              cursor: 'pointer',
            }}
          >
            <span>CLOSE</span>
            <Dismiss20Regular />
          </button>
        </div>

        <div style={{ maxWidth: '1120px', width: '100%', margin: '28px auto' }}>
          <div className="font-mono-editorial" style={{ fontSize: '11px', color: 'var(--vh-secondary)', fontWeight: 700, marginBottom: '16px' }}>
            SWITCH VECTORHIRE APPLICATION
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
              gap: '14px',
            }}
          >
            {VECTORHIRE_APPS.map((app) => (
              <Link
                key={app.id}
                href={app.href}
                onClick={() => setMenuOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '16px',
                  borderRadius: '14px',
                  border: pathname === app.href ? `2px solid ${app.color}` : '1px solid var(--vh-border)',
                  backgroundColor: 'var(--vh-surface)',
                  textDecoration: 'none',
                  color: 'var(--vh-ink)',
                }}
              >
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '12px',
                    backgroundColor: app.bgTint,
                    color: app.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {getAppIcon(app.id)}
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>{app.label}</div>
                  <div style={{ fontSize: '10px', color: 'var(--vh-ink-muted)' }}>{app.badge}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div
          style={{
            paddingTop: '16px',
            borderTop: '1px solid var(--vh-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '12px',
            color: 'var(--vh-ink-muted)',
          }}
        >
          <span>{displayName} · {displayRole}</span>
          <AskAiBadges compact />
        </div>
      </div>
    )}
    </>
  );
}
