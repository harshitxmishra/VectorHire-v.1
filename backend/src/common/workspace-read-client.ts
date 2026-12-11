import { ServiceUnavailableException } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { WORKSPACE_HEADER, type WorkspaceAccess } from '@/lib/workspaces/access';

export type WorkspaceReadContext = { access: WorkspaceAccess; token: string };

export function workspaceReadClient({ access, token }: WorkspaceReadContext) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new ServiceUnavailableException('Workspace reads are unavailable.');
  return createClient(url, key, {
    accessToken: async () => token,
    global: { headers: { [WORKSPACE_HEADER]: access.workspaceId } },
  });
}
