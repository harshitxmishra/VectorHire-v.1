import { verifyServerAuth } from '@/lib/auth/server-auth';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/client';
import { getCandidates } from '@/lib/services/candidate-service';

export interface AssessmentQueueItem {
  id: number;
  full_name: string;
  email: string;
  college: string;
  ai_score: number | null;
  jd_match_percentage: number | null;
  status: string;
  assessment_status: 'No recorded attempt' | 'Historical attempt unverified' | 'Recorded assessment completion' | 'Recorded interview eligibility';
  test_la: number | null;
  test_code: number | null;
  overall_score: number | null;
  last_email_recorded_at: string | null;
}

export async function GET(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) return auth.response ?? NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  try {
    const [candidates, { data: emailLogs, error: emailError }] =
      await Promise.all([
        getCandidates(),
        supabase
          .from('email_logs')
          .select('candidate_id, created_at')
          .eq('email_type', 'assessment')
          .order('created_at', { ascending: false }),
      ]);

    if (emailError) throw new Error('Assessment attempt history unavailable.');

    const latestEmailByCandidate = new Map<number, { created_at: string }>();
    (emailLogs ?? []).forEach((log) => {
      if (!latestEmailByCandidate.has(log.candidate_id)) {
        latestEmailByCandidate.set(log.candidate_id, { created_at: log.created_at });
      }
    });

    const queue: AssessmentQueueItem[] = (candidates ?? []).map((c) => {
      const overallScore =
        c.test_la !== null && c.test_code !== null ? Math.round((c.test_la + c.test_code) / 2) : null;
      const lastEmail = latestEmailByCandidate.get(c.id);

      let assessmentStatus: AssessmentQueueItem['assessment_status'] = 'No recorded attempt';
      if (c.status === 'Interview Eligible') assessmentStatus = 'Recorded interview eligibility';
      else if (c.status === 'Assessment Completed') assessmentStatus = 'Recorded assessment completion';
      else if (lastEmail) assessmentStatus = 'Historical attempt unverified';

      return {
        id: c.id,
        full_name: c.full_name,
        email: c.email,
        college: c.college,
        ai_score: c.ai_score,
        jd_match_percentage: null,
        status: c.status,
        assessment_status: assessmentStatus,
        test_la: c.test_la,
        test_code: c.test_code,
        overall_score: overallScore,
        last_email_recorded_at: lastEmail?.created_at ?? null,
      };
    });

    return NextResponse.json(queue);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load assessment queue.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
