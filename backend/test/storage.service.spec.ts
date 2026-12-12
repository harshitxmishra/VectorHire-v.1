import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StorageService } from '../src/storage/storage.service';
import { supabase } from '@/lib/supabase/client';

vi.mock('@/lib/supabase/client', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/supabase/local-private-client', () => ({ localPrivateClient: () => ({ client: supabase }) }));

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('AWS_ACCESS_KEY_ID', '');
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
  vi.resetAllMocks();
});

afterEach(() => vi.unstubAllEnvs());

it('creates only a short-lived private link for stored documents', async () => {
  const upload = vi.fn().mockResolvedValue({ data: { path: 'fixture.pdf' }, error: null });
  const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://private.example/document' }, error: null });
  vi.mocked(supabase.storage.from).mockReturnValue({ upload, createSignedUrl } as never);
  const service = new StorageService();
  await expect(service.uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic'))).resolves.toEqual({
    key: 'fixture.pdf', url: 'https://private.example/document', provider: 'supabase',
  });
  expect(createSignedUrl).toHaveBeenCalledWith('fixture.pdf', 900);
});

it('fails closed if private storage or link signing fails', async () => {
  const remove = vi.fn().mockResolvedValue({ error: null });
  vi.mocked(supabase.storage.from).mockReturnValue({
    upload: vi.fn().mockResolvedValue({ data: { path: 'fixture.pdf' }, error: null }),
    createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: { message: 'signing failed' } }),
    remove,
  } as never);
  const service = new StorageService();
  await expect(service.uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic')))
    .rejects.toThrow('Private document storage is unavailable');
  expect(remove).toHaveBeenCalledWith(['fixture.pdf']);
});

it('surfaces failed rollback when signing throws after upload', async () => {
  vi.mocked(supabase.storage.from).mockReturnValue({
    upload: vi.fn().mockResolvedValue({ data: { path: 'fixture.pdf' }, error: null }),
    createSignedUrl: vi.fn().mockRejectedValue(new Error('signing unavailable')),
    remove: vi.fn().mockResolvedValue({ error: { message: 'cleanup unavailable' } }),
  } as never);
  await expect(new StorageService().uploadDocument('fixture.pdf', Buffer.from('%PDF-synthetic')))
    .rejects.toThrow('Private document cleanup failed');
});

it('reports deletion errors so a cleanup worker can retry', async () => {
  vi.mocked(supabase.storage.from).mockReturnValue({
    remove: vi.fn().mockResolvedValue({ error: { message: 'remove failed' } }),
  } as never);
  await expect(new StorageService().deleteDocument('fixture.pdf')).rejects.toThrow('Private document cleanup failed');
});

it('stores tenant-scoped documents without public URLs and removes only canonical tenant keys', async () => {
  const key = '123e4567-e89b-42d3-a456-426614174000/candidates/12/123e4567-e89b-42d3-a456-426614174001';
  const upload = vi.fn().mockResolvedValue({ data: { path: key }, error: null });
  const remove = vi.fn().mockResolvedValue({ error: null });
  vi.mocked(supabase.storage.from).mockReturnValue({ upload, remove } as never);
  const service = new StorageService();
  await expect(service.storePrivateSupabaseDocument(key, Buffer.from('%PDF-fixture'))).resolves.toBeUndefined();
  await expect(service.deletePrivateSupabaseDocument(key)).resolves.toBeUndefined();
  expect(upload).toHaveBeenCalledWith(key, expect.any(Buffer), { contentType: 'application/pdf', upsert: false });
  expect(remove).toHaveBeenCalledWith([key]);
  await expect(service.deletePrivateSupabaseDocument('other-workspace/candidates/12/file.pdf')).rejects.toThrow('Invalid private document key');
});
