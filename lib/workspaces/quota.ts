import { supabase } from '@/lib/supabase/client';

export class WorkspaceQuotaError extends Error {
  constructor(readonly status: 429 | 503, message: string) {
    super(message);
  }
}

export async function consumeWorkspaceQuota(kind: 'ai' | 'email') {
  const { data, error } = await supabase.rpc('consume_workspace_quota', { p_kind: kind });
  if (error || typeof data !== 'boolean') throw new WorkspaceQuotaError(503, 'Usage quota is temporarily unavailable.');
  if (!data) throw new WorkspaceQuotaError(429, 'Usage limit reached. Try again later.');
}
