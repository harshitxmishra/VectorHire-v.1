vi.mock('@/lib/workspaces/quota', () => ({ consumeWorkspaceQuota: vi.fn().mockResolvedValue(undefined) }));
import { expect, it, vi } from 'vitest';
import { aiGenerateJSON } from '@/lib/ai/client';
import { getProviderChain } from '@/lib/ai/providers';
import type { AIGenerateJSONInput, AIProvider } from '@/lib/ai/types';

vi.mock('@/lib/ai/providers', () => ({ getProviderChain: vi.fn() }));
const input: AIGenerateJSONInput = {
  prompt: 'Fixture assessment',
  schema: {
    type: 'object',
    properties: { score: { type: 'number', minimum: 0, maximum: 100 } },
    required: ['score'],
  },
};
const provider = (result: unknown): AIProvider => ({
  name: 'fixture', generateJSON: vi.fn().mockResolvedValue(result), generateText: vi.fn(),
});

it('fails over after malformed or domain-invalid responses and accepts a valid replacement', async () => {
  const malformed = provider({ score: '90' });
  const invalid = provider({ score: 95 });
  vi.mocked(getProviderChain).mockReturnValue([malformed, invalid, provider({ score: 60 })]);
  await expect(aiGenerateJSON<{ score: number }>(input, (value) => value.score < 80))
    .resolves.toEqual({ score: 60 });
  expect(malformed.generateJSON).toHaveBeenCalledTimes(1);
  expect(invalid.generateJSON).toHaveBeenCalledTimes(1);
});

it('rejects an unusable chain and an unconfigured environment', async () => {
  vi.mocked(getProviderChain).mockReturnValue([provider({ score: 101 })]);
  await expect(aiGenerateJSON(input)).rejects.toThrow('failed across all configured providers');
  vi.mocked(getProviderChain).mockReturnValue([]);
  await expect(aiGenerateJSON(input)).rejects.toThrow('No AI provider');
});
