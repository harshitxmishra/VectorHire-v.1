'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSupabaseAuthClient } from '@/lib/supabase/auth-client';
import { useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { WORKSPACE_HEADER, isWorkspaceId, type WorkspaceAccess, type WorkspaceMembership } from '@/lib/workspaces/access';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl?: string;
  workspaceName?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  workspaceName: string;
  workspaceId: string | null;
  signInWithPassword: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithPassword: (
    email: string,
    password: string,
    name: string
  ) => Promise<{ error?: string; requiresEmailConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  selectWorkspace: (id?: string) => void;
  workspaceOptions: WorkspaceMembership[];
  workspaceError: string | null;
  workspacePending: boolean;
  updateUser: (updates: Partial<Pick<AuthUser, 'name'>>) => void;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  accessToken: null,
  loading: true,
  workspaceName: '',
  workspaceId: null,
  signInWithPassword: async () => ({}),
  signUpWithPassword: async () => ({}),
  signOut: async () => {},
  selectWorkspace: () => {},
  workspaceOptions: [],
  workspaceError: null,
  workspacePending: false,
  updateUser: () => {},
  getAccessToken: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaceAccess, setWorkspaceAccess] = useState<WorkspaceAccess | null>(null);
  const [workspaceOptions, setWorkspaceOptions] = useState<WorkspaceMembership[]>([]);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspacePending, setWorkspacePending] = useState(false);
  const [workspaceRequest, setWorkspaceRequest] = useState<{ id?: string } | null>(null);
  const router = useRouter();

  const syncUserFromSession = useCallback((activeSession: Session | null) => {
    setSession(activeSession);
    if (activeSession?.user) {
      const meta = activeSession.user.user_metadata || {};
      const fullName =
        meta.full_name ||
        meta.name ||
        (activeSession.user.email ? activeSession.user.email.split('@')[0] : 'Recruiter');
      const role = 'Signed in';

      setUser({
        id: activeSession.user.id,
        email: activeSession.user.email || '',
        name: fullName,
        role: role,
        avatarUrl: meta.avatar_url,
      });

      // Synchronize session cookie so server-side verifyServerAuth can read it as fallback
      if (typeof document !== 'undefined' && activeSession.access_token) {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `sb-access-token=${activeSession.access_token}; path=/; SameSite=Lax; max-age=3600${secure}`;
      }
    } else {
      setUser(null);
      if (typeof document !== 'undefined') {
        document.cookie = 'sb-access-token=; path=/; max-age=0; SameSite=Lax';
        document.cookie = 'vh-workspace=; path=/; max-age=0; SameSite=Lax';
      }
    }
  }, []);

  useEffect(() => {
    const token = session?.access_token;
    const subject = session?.user.id;
    if (!token || !subject) return;

    const abort = new AbortController();
    setWorkspacePending(true);
    setWorkspaceError(null);
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (workspaceRequest?.id) headers.set(WORKSPACE_HEADER, workspaceRequest.id);
    const choose = workspaceRequest && !workspaceRequest.id;
    fetch(choose ? '/api/workspace?choose=1' : '/api/workspace', { headers, signal: abort.signal })
      .then(async (response) => {
        const body = await response.json();
        if (abort.signal.aborted) return;
        if (!response.ok || body.id !== subject || typeof body.workspaceId !== 'string' || !isWorkspaceId(body.workspaceId)) {
          setWorkspaceAccess(null);
          setWorkspaceOptions(Array.isArray(body.workspaces) ? body.workspaces : []);
          setWorkspaceError(body.error || 'Workspace access is unavailable.');
          return;
        }

        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `vh-workspace=${body.workspaceId}; path=/; SameSite=Lax${secure}`;
        setWorkspaceAccess(body);
        setWorkspaceOptions([]);
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setWorkspaceAccess(null);
          setWorkspaceOptions([]);
          setWorkspaceError('Workspace access is unavailable.');
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setWorkspacePending(false);
      });
    return () => abort.abort();
  }, [session?.access_token, session?.user.id, workspaceRequest]);

  useEffect(() => {
    const supabase = getSupabaseAuthClient();

    if (!supabase) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    // 1. Initial session check
    supabase.auth
      .getSession()
      .then(({ data: { session: initialSession }, error }) => {
        if (!isMounted) return;
        if (error) {
          syncUserFromSession(null);
        } else {
          syncUserFromSession(initialSession);
        }
        setLoading(false);
      })
      .catch(() => {
        if (isMounted) {
          syncUserFromSession(null);
          setLoading(false);
        }
      });

    // 2. Real-time auth state subscription
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (!isMounted) return;
      syncUserFromSession(currentSession);
      setLoading(false);
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [syncUserFromSession]);

  const signInWithPassword = async (email: string, password: string): Promise<{ error?: string }> => {
    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      return { error: 'Authentication service is not configured. Please check Supabase connection.' };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { error: error.message };
      }

      if (data.session) {
        syncUserFromSession(data.session);
      }

      return {};
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'An unexpected error occurred during sign in.',
      };
    }
  };

  const signUpWithPassword = async (
    email: string,
    password: string,
    name: string
  ): Promise<{ error?: string; requiresEmailConfirmation?: boolean }> => {
    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      return { error: 'Authentication service is not configured.' };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name.trim(),
          },
        },
      });

      if (error) {
        return { error: error.message };
      }

      // Check if email confirmation is required by Supabase
      if (data.user && !data.session) {
        return { requiresEmailConfirmation: true };
      }

      if (data.session) {
        syncUserFromSession(data.session);
      }

      return {};
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'An unexpected error occurred during sign up.',
      };
    }
  };

  const signOut = async () => {
    const supabase = getSupabaseAuthClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Continue clearing state even if remote call fails
      }
    }
    setWorkspaceAccess(null);
    setWorkspaceRequest(null);
    setWorkspaceOptions([]);
    setWorkspaceError(null);
    setWorkspacePending(false);
    syncUserFromSession(null);
    router.push('/login');
  };

  const selectWorkspace = (id?: string) => {
    setWorkspaceAccess(null);
    setWorkspacePending(true);
    setWorkspaceRequest({ id });
  };

  const updateUser = (updates: Partial<Pick<AuthUser, 'name'>>) => {
    setUser((previous) => previous ? { ...previous, ...updates } : null);
  };

  const getAccessToken = async (): Promise<string | null> => {
    if (session?.access_token) {
      return session.access_token;
    }
    const supabase = getSupabaseAuthClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token || null;
    }
    return null;
  };

  const activeWorkspace = workspaceAccess?.id === user?.id ? workspaceAccess : null;

  return (
    <AuthContext.Provider
      value={{
        user: user ? { ...user, role: activeWorkspace?.role ?? user.role } : null,
        session,
        accessToken: session?.access_token || null,
        loading,
        workspaceName: activeWorkspace?.workspaceName ?? '',
        workspaceId: activeWorkspace?.workspaceId ?? null,
        signInWithPassword,
        signUpWithPassword,
        signOut,
        selectWorkspace,
        workspaceOptions,
        workspaceError,
        workspacePending,
        updateUser,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
