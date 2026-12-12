import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase/client';
import { runWithWorkspace } from '@/lib/workspaces/request-context';

const first = '22222222-2222-4222-8222-222222222222';
const second = '33333333-3333-4333-8333-333333333333';

afterEach(() => vi.unstubAllGlobals());

describe('workspace database transport', () => {
  it('fails closed without a workspace and keeps concurrent requests separate', async () => {
    const fetch = vi.fn(async (_input: URL) => Response.json([]));
    vi.stubGlobal('fetch', fetch);
    const unscoped = await supabase.from('candidates').select('id').retry(false);
    expect(unscoped.error?.message).toContain('verified workspace');
    expect(fetch).not.toHaveBeenCalled();

    await Promise.all([first, second].map((id) => runWithWorkspace(id, async () => {
      await supabase.from('candidates').select('id').eq('workspace_id', 'untrusted');
    })));
    const scopes = fetch.mock.calls.map(([url]) => url.searchParams.get('workspace_id'));
    expect(scopes.sort()).toEqual([`eq.${first}`, `eq.${second}`]);
  });

  it('sets bulk insert columns, constrains updates and deletes, and supplies workspace arguments to RPCs', async () => {
    const fetch = vi.fn(async (_input: URL, _init?: RequestInit) => Response.json([]));
    vi.stubGlobal('fetch', fetch);
    await runWithWorkspace(first, async () => {
      await supabase.from('candidates').insert([{ id: 12, email: 'case@example.test', workspace_id: second }]);
      await supabase.from('candidates').update({ status: 'Reviewed', workspace_id: second }).eq('id', 12);
      await supabase.from('candidates').delete().eq('id', 12);
      await supabase.rpc('import_dataset_atomic', { p_workspace_id: second });
    });
    const [[insertUrl, insert], [updateUrl, update], [deleteUrl], [, rpc]] = fetch.mock.calls;
    expect(insertUrl.searchParams.get('columns')).toBe('"email","workspace_id"');
    expect(JSON.parse(String(insert?.body))).toEqual([{ email: 'case@example.test', workspace_id: first }]);
    expect(updateUrl.searchParams.get('workspace_id')).toBe(`eq.${first}`);
    expect(JSON.parse(String(update?.body))).toEqual({ status: 'Reviewed' });
    expect(deleteUrl.searchParams.get('workspace_id')).toBe(`eq.${first}`);
    expect(JSON.parse(String(rpc?.body))).toEqual({ p_workspace_id: first });
  });
});
