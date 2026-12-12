import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { requireVerifiedWorkspaceId } from '@/lib/workspaces/request-context';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'https://placeholder.supabase.co';

// This app calls Supabase only from server-side API routes (never from
// client components), so it uses the service role key to bypass RLS.
// Do not import this client into any "use client" component.
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

const tables = new Set([
  'candidates', 'job_descriptions', 'interviews', 'job_match_results', 'dataset_uploads',
  'email_logs', 'candidate_timeline', 'offer_letters', 'sourced_prospects', 'candidature',
  'agent_evaluation_traces', 'workflow_audit_logs', 'ai_evaluation_cache', 'github_intelligence_cache',
]);
const workspaceFunctions = new Set(['import_dataset_atomic', 'match_candidates_to_job', 'consume_workspace_quota']);
const independentFunctions = new Set(['vectorhire_database_health', 'find_offer_by_token']);
const auth = { persistSession: false, autoRefreshToken: false };

function scopeInsert(row: Record<string, unknown>, workspaceId: string) {
  // PostgREST selects bulk insert columns from the original payload. The column
  // list is updated below to include the workspace and exclude caller-owned IDs.
  const { id: _id, ...values } = row;
  return { ...values, workspace_id: workspaceId };
}

export const supabase = createClient(supabaseUrl, serviceRoleKey ?? anonKey, {
  auth,
  global: {
    async fetch(input, init) {
      const url = new URL(String(input));
      init = { ...init, cache: 'no-store' };
      const method = init?.method ?? 'GET';
      if (url.origin !== new URL(supabaseUrl).origin) throw new Error('Unexpected Supabase origin.');

      const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (rpc && independentFunctions.has(rpc) && method === 'POST') return fetch(url, init);

      const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (rpc && workspaceFunctions.has(rpc) && method === 'POST') {
        const workspaceId = await requireVerifiedWorkspaceId();
        const values = JSON.parse(String(init?.body));
        return fetch(url, { ...init, body: JSON.stringify({ ...values, p_workspace_id: workspaceId }) });
      }

      if (!table || !tables.has(table)) throw new Error('Supabase operation is outside the workspace data boundary.');
      const workspaceId = await requireVerifiedWorkspaceId();
      if (method === 'POST') {
        const payload = JSON.parse(String(init?.body));
        const values = Array.isArray(payload)
          ? payload.map((row) => scopeInsert(row, workspaceId))
          : scopeInsert(payload, workspaceId);
        const columns = url.searchParams.get('columns');
        if (columns) {
          const writable = columns.split(',').filter((column) => !['"id"', '"workspace_id"'].includes(column));
          url.searchParams.set('columns', [...writable, '"workspace_id"'].join(','));
        }
        return fetch(url, { ...init, body: JSON.stringify(values) });
      }

      url.searchParams.set('workspace_id', `eq.${workspaceId}`);
      if (method === 'PATCH') {
        const { id: _id, workspace_id: _workspaceId, ...values } = JSON.parse(String(init?.body));
        return fetch(url, { ...init, body: JSON.stringify(values) });
      }
      if (!['GET', 'HEAD', 'DELETE'].includes(method)) throw new Error('Unsupported workspace operation.');
      return fetch(url, init);
    },
  },
});

// Storage objects have their own access mechanism. Recruiting queries always
// use the scoped client above.
export const documentStorage: SupabaseClient['storage'] = createClient(supabaseUrl, serviceRoleKey ?? anonKey, { auth }).storage;
