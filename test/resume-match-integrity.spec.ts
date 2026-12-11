import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/ai/resume-match/route';
import { extractTextFromBase64 } from '@/lib/services/resume-service';
import { aiGenerateJSON } from '@/lib/ai/client';

vi.mock('@/lib/services/resume-service', () => ({ extractTextFromBase64: vi.fn() }));
vi.mock('@/lib/ai/client', () => ({ aiGenerateJSON: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

function request() {
  const body = new FormData();
  body.append('jobDescription', 'Maintain a production TypeScript service');
  body.append('file', new File(['Synthetic PDF fixture'], 'fixture.pdf', { type: 'application/pdf' }));
  return new Request('http://localhost/api/ai/resume-match', { method: 'POST', body });
}

it('does not invoke scoring with unavailable resume evidence', async () => {
  vi.mocked(extractTextFromBase64).mockResolvedValue('UNAVAILABLE');
  const res = await POST(request());
  expect(res.ok).toBe(false);
  expect(await res.json()).not.toHaveProperty('matchPercentage');
  expect(aiGenerateJSON).not.toHaveBeenCalled();
});

it('does not return a malformed match as successful', async () => {
  vi.mocked(extractTextFromBase64).mockResolvedValue('Maintained a typed queue worker.');
  vi.mocked(aiGenerateJSON).mockResolvedValue({ matchPercentage: 97 });
  const res = await POST(request());
  expect(res.status).toBe(502);
  expect(await res.json()).not.toHaveProperty('matchPercentage');
});
