function isLoopbackUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Legacy recruiting repositories can only be exercised against isolated local fixtures. */
export function legacyOperationsAvailable(): boolean {
  return process.env.NODE_ENV === 'development'
    && process.env.VECTORHIRE_LOCAL_FIXTURES === 'true'
    && isLoopbackUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    && (!process.env.SUPABASE_URL || isLoopbackUrl(process.env.SUPABASE_URL));
}

export function legacyHttpOperationsAvailable(): boolean {
  return legacyOperationsAvailable() && process.env.VECTORHIRE_LOCAL_LEGACY_HTTP === 'true';
}
