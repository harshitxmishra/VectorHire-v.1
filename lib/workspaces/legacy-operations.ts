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

function isHttpUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Legacy recruiting repositories require development mode and either local fixtures or explicit hosted-dev opt-in. */
export function legacyOperationsAvailable(): boolean {
  if (process.env.NODE_ENV !== 'development') return false;
  if (process.env.VECTORHIRE_ALLOW_HOSTED_DEV === 'true') {
    const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const serverUrl = process.env.SUPABASE_URL;
    return isHttpUrl(publicUrl) && (!serverUrl || isHttpUrl(serverUrl));
  }
  return process.env.VECTORHIRE_LOCAL_FIXTURES === 'true'
    && isLoopbackUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    && (!process.env.SUPABASE_URL || isLoopbackUrl(process.env.SUPABASE_URL));
}
