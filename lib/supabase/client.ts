import { createClient } from '@supabase/supabase-js';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'https://placeholder.supabase.co';
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Legacy repositories run against loopback fixtures only. Hosted user requests
// use request-scoped clients at the authorization boundary.
const fixtureKey = legacyOperationsAvailable() ? process.env.SUPABASE_SERVICE_ROLE_KEY : undefined;

export const supabase = createClient(url, fixtureKey ?? publishableKey ?? 'placeholder-key', {
  auth: { persistSession: false, autoRefreshToken: false },
});
