import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isWorkspaceId } from './access';

export const VERIFIED_WORKSPACE_HEADER = 'x-vh-verified-workspace';

const workspaceContext = new AsyncLocalStorage<string>();

export function runWithWorkspace<T>(workspaceId: string, fn: () => T): T {
  if (!isWorkspaceId(workspaceId)) throw new Error('A verified workspace is required.');
  return workspaceContext.run(workspaceId, fn);
}

export function encodeWorkspaceContext(workspaceId: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !isWorkspaceId(workspaceId)) throw new Error('Workspace signing is unavailable.');
  const signature = createHmac('sha256', key).update(`vectorhire:workspace:${workspaceId}`).digest('hex');
  return `${workspaceId}.${signature}`;
}

export async function getVerifiedWorkspaceId(): Promise<string | undefined> {
  const fromStore = workspaceContext.getStore();
  if (fromStore) return fromStore;

  try {
    const { headers } = await import('next/headers');
    const value = (await headers()).get(VERIFIED_WORKSPACE_HEADER);
    const workspaceId = value?.split('.')[0];
    if (!value || !workspaceId || !isWorkspaceId(workspaceId)) return;
    const expected = encodeWorkspaceContext(workspaceId);
    if (value.length === expected.length && timingSafeEqual(Buffer.from(value), Buffer.from(expected))) return workspaceId;
  } catch {
    // Nest workers and code outside a Next request must supply their own context.
  }
}

export async function requireVerifiedWorkspaceId(): Promise<string> {
  const workspaceId = await getVerifiedWorkspaceId();
  if (!workspaceId) throw new Error('A verified workspace is required.');
  return workspaceId;
}

export async function workspaceDocumentPath(key: string): Promise<string> {
  if (!key.split('/').every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..')) {
    throw new Error('Invalid document key.');
  }
  return `workspaces/${await requireVerifiedWorkspaceId()}/${key}`;
}
