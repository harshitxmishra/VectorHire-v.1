import { hasEvidenceText } from '@/lib/ai/validation';
import { supabase } from '@/lib/supabase/client';
import { aiGenerateText } from '@/lib/ai/client';
import { safeFetchResumeBuffer } from '@/lib/utils/ssrf-protection';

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
  const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
  const workspaceId = await getVerifiedWorkspaceId();
  let startUpdate = supabase
    .from('candidates')
    .update({ parsing_status: 'pending' })
    .eq('id', candidateId);
  if (workspaceId) startUpdate = startUpdate.eq('workspace_id', workspaceId);
  await startUpdate;

  try {
    const resumeText = await extractResumeText(resumeUrl);

    let okUpdate = supabase
      .from('candidates')
      .update({
        resume_text: resumeText,
        parsing_status: 'success',
        parsed_at: new Date().toISOString(),
      })
      .eq('id', candidateId);
    if (workspaceId) okUpdate = okUpdate.eq('workspace_id', workspaceId);
    const { error } = await okUpdate;

    if (error) {
      throw new Error(error.message);
    }

    return { candidateId, status: 'success' as const };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Resume parsing failed.';

    let failUpdate = supabase
      .from('candidates')
      .update({
        parsing_status: 'failed',
        parsed_at: new Date().toISOString(),
      })
      .eq('id', candidateId);
    if (workspaceId) failUpdate = failUpdate.eq('workspace_id', workspaceId);
    await failUpdate;

    return { candidateId, status: 'failed' as const, error: message };
  }
}
