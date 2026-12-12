'use client';

import { makeStyles, tokens, Toaster } from '@fluentui/react-components';
import { Sidebar } from './sidebar';
import { Navbar } from './navbar';
import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APP_TOASTER_ID } from '@/lib/hooks/use-app-toast';
import { AuthGuard } from '@/components/auth/auth-guard';
import { VECTORHIRE_APPS } from '@/components/os/VectorHireApps';
import { getAppIcon } from '@/components/os/OdooAppLauncher';
import { AskAiBadges } from '@/components/os/AskAiBadges';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    height: '100vh',
    width: '100vw',
    overflow: 'hidden',
    backgroundColor: 'var(--vh-bg)',
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minWidth: 0,
    height: '100vh',
    overflow: 'hidden',
    backgroundColor: 'var(--vh-bg)',
  },
  content: {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
    paddingTop: '20px',
    paddingBottom: '40px',
    paddingLeft: '24px',
    paddingRight: '24px',
    backgroundColor: 'var(--vh-bg)',
  },
  contentInner: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    maxWidth: '1440px',
    width: '100%',
    marginLeft: 'auto',
    marginRight: 'auto',
  },
});

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const styles = useStyles();
  const pathname = usePathname();
  const activeApp = VECTORHIRE_APPS.find(
    (app) => pathname === app.href || (app.href !== '/dashboard' && pathname.startsWith(app.href))
  );

  return (
    <AuthGuard>
      <div className={styles.root}>
        <Toaster toasterId={APP_TOASTER_ID} />
        <Sidebar />
        <div className={styles.main}>
          <Navbar />
          <main className={styles.content}>
            <div className={styles.contentInner}>
              {activeApp && activeApp.id !== 'dashboard' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--vh-surface)',
                    border: '1px solid var(--vh-border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        backgroundColor: activeApp.bgTint,
                        color: activeApp.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {getAppIcon(activeApp.id)}
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--vh-ink)' }}>
                          VectorHire {activeApp.label}
                        </span>
                        <span
                          className="font-mono-editorial"
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            backgroundColor: activeApp.bgTint,
                            color: activeApp.color,
                          }}
                        >
                          {activeApp.badge}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--vh-ink-muted)' }}>
                        {activeApp.shortDesc}
                      </div>
                    </div>
                  </div>
                  <Link
                    href="/dashboard"
                    className="link-line"
                    style={{ fontSize: '12px', fontWeight: 600, color: 'var(--vh-secondary)' }}
                  >
                    ← Back to Scoreboard
                  </Link>
                </div>
              )}

              {children}

              <div
                style={{
                  marginTop: '12px',
                  paddingTop: '14px',
                  borderTop: '1px solid var(--vh-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                  fontSize: '11px',
                  color: 'var(--vh-ink-muted)',
                }}
              >
                <span>© 2026 VectorHire OS · All rights reserved.</span>
                <AskAiBadges compact />
              </div>
            </div>
          </main>
        </div>
      </div>
    </AuthGuard>
  );
}
