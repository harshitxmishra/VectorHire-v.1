import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { uploadDocument, getPresignedDownloadUrl, deleteDocument } from '@/lib/services/storage-service';
import { supabase } from '@/lib/supabase/client';

vi.mock('@/lib/supabase/client', () => ({ supabase: { storage: { from: vi.fn() } } }));

describe('Document storage authorization boundary', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it('holds upload, signing, and deletion outside isolated fixtures', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    await expect(uploadDocument('fixture.pdf', Buffer.from('fixture'))).rejects.toThrow('Document storage is restricted');
    await expect(getPresignedDownloadUrl('fixture.pdf')).rejects.toThrow('Document storage is restricted');
    await expect(deleteDocument('fixture.pdf')).rejects.toThrow('Document storage is restricted');
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });

  it('preserves local fallback behavior for explicit loopback fixtures', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('AWS_ACCESS_KEY_ID', '');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
    vi.mocked(supabase.storage.from).mockReturnValue({
      upload: vi.fn().mockResolvedValue({ data: null, error: { message: 'Fixture storage unavailable' } }),
      createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: { message: 'Fixture storage unavailable' } }),
    } as never);
    expect(await uploadDocument('fixture.pdf', Buffer.from('fixture'))).toMatchObject({ key: 'fixture.pdf', provider: 'local' });
    expect(await getPresignedDownloadUrl('fixture.pdf')).toBe('');
  });
});
