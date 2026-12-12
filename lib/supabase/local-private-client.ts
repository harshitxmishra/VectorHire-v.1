import { createClient } from '@supabase/supabase-js';
import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';

/** Used by explicitly bounded private capabilities against synthetic fixtures. */
export function localPrivateClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!scopedOperationsAvailable() || !url || !key) throw new Error('Private fixture service is unavailable.');
  return { client: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) } }), url };
}
