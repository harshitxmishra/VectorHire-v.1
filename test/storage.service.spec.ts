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

  it('does not fabricate storage success or expose PDF bytes when storage is unavailable', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('AWS_ACCESS_KEY_ID', '');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
    const remove = vi.fn().mockResolvedValue({ error: null });
    vi.mocked(supabase.storage.from).mockReturnValue({
      upload: vi.fn().mockResolvedValue({ data: null, error: { message: 'Fixture storage unavailable' } }),
      createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: { message: 'Fixture storage unavailable' } }),
      remove,
    } as never);
    await expect(uploadDocument('fixture.pdf', Buffer.from('fixture'))).rejects.toThrow('Private document storage is unavailable');
    await expect(getPresignedDownloadUrl('fixture.pdf')).rejects.toThrow('Private document link is unavailable');
    expect(remove).not.toHaveBeenCalled();
  });

  it('returns only a short-lived signed link and rolls back upload if signing fails', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('AWS_ACCESS_KEY_ID', '');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
    const upload = vi.fn().mockResolvedValue({ data: { path: 'fixture.pdf' }, error: null });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://private.example/signed' }, error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    vi.mocked(supabase.storage.from).mockReturnValue({ upload, createSignedUrl, remove } as never);

    await expect(uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic'))).resolves.toEqual({
      key: 'fixture.pdf', url: 'https://private.example/signed', provider: 'supabase',
    });
    expect(createSignedUrl).toHaveBeenCalledWith('fixture.pdf', 900);

    createSignedUrl.mockResolvedValueOnce({ data: null, error: { message: 'sign failed' } });
    await expect(uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic'))).rejects.toThrow('Private document storage is unavailable');
    expect(remove).toHaveBeenCalledWith(['fixture.pdf']);

    createSignedUrl.mockRejectedValueOnce(new Error('signing unavailable'));
    remove.mockRejectedValueOnce(new Error('cleanup unavailable'));
    await expect(uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic'))).rejects.toThrow('Private document cleanup failed');
  });

  it('surfaces cleanup failure instead of reporting false deletion success', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('AWS_ACCESS_KEY_ID', '');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
    vi.mocked(supabase.storage.from).mockReturnValue({
      remove: vi.fn().mockResolvedValue({ error: { message: 'remove failed' } }),
    } as never);
    await expect(deleteDocument('fixture.pdf')).rejects.toThrow('Private document cleanup failed');
  });
});
