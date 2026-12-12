import { hasEvidenceText } from '@/lib/ai/validation';
import { supabase } from '@/lib/supabase/client';
import { aiGenerateText } from '@/lib/ai/client';
import { safeFetchResumeBuffer } from '@/lib/utils/ssrf-protection';
import { hybridStagingAvailable, scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';

export interface ResumeFetchResult {
  base64: string;
  mimeType: string;
}

export async function fetchResumeFile(resumeUrl: string): Promise<ResumeFetchResult> {
  const { buffer, contentType } = await safeFetchResumeBuffer(resumeUrl);
  const base64 = Buffer.from(buffer).toString('base64');

  return {
    base64,
    mimeType: contentType.includes('pdf') ? 'application/pdf' : 'application/pdf',
  };
}

export async function extractTextFromBase64(base64: string, mimeType: string): Promise<string> {
  const endpoint = process.env.VECTORHIRE_LOCAL_RESUME_EXTRACTOR_URL;
  if (endpoint || hybridStagingAvailable()) {
    if (!scopedOperationsAvailable() || !endpoint || mimeType !== 'application/pdf') throw new Error('Local PDF extraction unavailable.');
    const url = new URL(endpoint);
    if (url.origin !== `http://127.0.0.1:${url.port}` || !url.port || url.username || url.password
      || url.pathname !== '/extract' || url.search || url.hash || base64.length > 7 * 1024 * 1024) {
      throw new Error('Local PDF extraction unavailable.');
    }
    const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base64, mimeType }) });
    if (!response.ok) throw new Error('Local PDF extraction failed.');
    const result = await response.json();
    if (!hasEvidenceText(result?.text) || result.text.length > 76800) throw new Error('No readable resume text was extracted.');
    return result.text;
  }
  const extracted = await aiGenerateText({
    prompt:
      'Extract all readable text content from this resume document. ' +
      'Return ONLY the extracted text, preserving the original structure with line breaks. ' +
      'Do not summarize, omit, or add any commentary. If no text is readable, return only UNAVAILABLE.',
    document: { mimeType, base64 },
  });
  if (!hasEvidenceText(extracted)) throw new Error('No readable resume text was extracted.');
  return extracted;
}

export async function extractResumeText(resumeUrl: string): Promise<string> {
  const { base64, mimeType } = await fetchResumeFile(resumeUrl);
  return extractTextFromBase64(base64, mimeType);
}

export async function parseResumeForCandidate(candidateId: number, resumeUrl: string) {
  await supabase
    .from('candidates')
    .update({ parsing_status: 'pending' })
    .eq('id', candidateId);

  try {
    const resumeText = await extractResumeText(resumeUrl);

    const { error } = await supabase
      .from('candidates')
      .update({
        resume_text: resumeText,
        parsing_status: 'success',
        parsed_at: new Date().toISOString(),
      })
      .eq('id', candidateId);

    if (error) {
      throw new Error(error.message);
    }

    return { candidateId, status: 'success' as const };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Resume parsing failed.';

    await supabase
      .from('candidates')
      .update({
        parsing_status: 'failed',
        parsed_at: new Date().toISOString(),
      })
      .eq('id', candidateId);

    return { candidateId, status: 'failed' as const, error: message };
  }
}
