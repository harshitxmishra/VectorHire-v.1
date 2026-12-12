import { legacyOperationsAvailable } from './legacy-operations';

/** Explicitly selected synthetic staging database; never enables legacy repositories. */
export function hybridStagingAvailable(): boolean {
  if (process.env.NODE_ENV !== 'development' || process.env.VECTORHIRE_HYBRID_STAGING !== 'true') return false;
  const ref = process.env.VECTORHIRE_STAGING_PROJECT_REF ?? '';
  if (!/^[a-z]{20}$/.test(ref) || ['cnhubgisadpxjipeqpic', 'dhgdueglazyuoqlajwcn'].includes(ref)) return false;
  const expected = `https://${ref}.supabase.co`;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== expected
    || (process.env.SUPABASE_URL && process.env.SUPABASE_URL !== expected)) return false;
  // Explicit local frontend binding is required; deployment environments cannot opt in.
  if (process.env.VERCEL || process.env.CI) return false;
  try {
    const origin = new URL(process.env.FRONTEND_URL ?? '');
    return origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
      && !!origin.port && origin.origin === process.env.FRONTEND_URL && !origin.username && !origin.password;
  } catch { return false; }
}

export function scopedOperationsAvailable(): boolean {
  return legacyOperationsAvailable() || hybridStagingAvailable();
}
