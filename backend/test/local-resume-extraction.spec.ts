import { afterEach, expect, it, vi } from 'vitest';
vi.mock('@/lib/ai/client', () => ({ aiGenerateText: vi.fn() }));
import { aiGenerateText } from '@/lib/ai/client';
import { extractTextFromBase64 } from '@/lib/services/resume-service';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function hybrid() {
  vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('VERCEL', ''); vi.stubEnv('CI', '');
  vi.stubEnv('VECTORHIRE_HYBRID_STAGING', 'true'); vi.stubEnv('VECTORHIRE_STAGING_PROJECT_REF', 'abcdefghijklmnopqrst');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('FRONTEND_URL', 'http://127.0.0.1:3000');
}
it('uses loopback extraction in hybrid staging and never falls through to paid providers', async () => {
  hybrid(); vi.stubEnv('VECTORHIRE_LOCAL_RESUME_EXTRACTOR_URL', 'http://127.0.0.1:8124/extract');
  const request = vi.fn().mockResolvedValue(Response.json({ text: 'Synthetic candidate built PostgreSQL services.' }));
  vi.stubGlobal('fetch', request);
  await expect(extractTextFromBase64('JVBERi0=', 'application/pdf')).resolves.toContain('PostgreSQL');
  request.mockResolvedValue(new Response('', { status: 422 }));
  await expect(extractTextFromBase64('JVBERi0=', 'application/pdf')).rejects.toThrow();
  expect(aiGenerateText).not.toHaveBeenCalled();
});
it('requires local extraction configuration and denies remote extractor URLs', async () => {
  hybrid(); vi.stubEnv('VECTORHIRE_LOCAL_RESUME_EXTRACTOR_URL', '');
  await expect(extractTextFromBase64('JVBERi0=', 'application/pdf')).rejects.toThrow();
  vi.stubEnv('VECTORHIRE_LOCAL_RESUME_EXTRACTOR_URL', 'https://example.test/extract');
  const request = vi.fn(); vi.stubGlobal('fetch', request);
  await expect(extractTextFromBase64('JVBERi0=', 'application/pdf')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled(); expect(aiGenerateText).not.toHaveBeenCalled();
});
