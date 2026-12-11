import { ServiceUnavailableException } from '@nestjs/common';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import { MINILM_MODEL } from './evidence-intelligence.contract';

export async function embedLocally(inputs: string[]): Promise<number[][]> {
  const unavailable = () => new ServiceUnavailableException('Local evidence embeddings are unavailable.');
  const endpoint = process.env.VECTORHIRE_LOCAL_EMBEDDING_URL;
  if (!legacyOperationsAvailable() || !endpoint) throw unavailable();
  try {
    const url = new URL(endpoint);
    if (url.origin !== `http://127.0.0.1:${url.port}` || url.username || url.password) throw unavailable();
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MINILM_MODEL, inputs }),
    });
    if (!response.ok) throw unavailable();
    const result = await response.json();
    if (result?.model !== MINILM_MODEL || !Array.isArray(result.vectors) || result.vectors.length !== inputs.length
      || result.vectors.some((vector: unknown) => !Array.isArray(vector) || vector.length !== 384
        || !vector.every((value) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 10)
        || !vector.some((value) => value !== 0))) throw unavailable();
    return result.vectors;
  } catch {
    throw unavailable();
  }
}
