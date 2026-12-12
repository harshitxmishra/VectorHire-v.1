import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/client';
import { generateIcsInvite } from '@/lib/services/calendar-service';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const interviewId = Number(id);

    if (!Number.isFinite(interviewId) || interviewId <= 0) {
      return NextResponse.json({ error: 'Invalid interview ID' }, { status: 400 });
    }

    const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
    const workspaceId = await getVerifiedWorkspaceId();
    let interviewQuery = supabase
      .from('interviews')
      .select('*, candidates(full_name, email)')
      .eq('id', interviewId);
    if (workspaceId) interviewQuery = interviewQuery.eq('workspace_id', workspaceId);
    const { data: interview, error } = await interviewQuery.single();

    if (error || !interview) {
      return NextResponse.json({ error: 'Interview not found' }, { status: 404 });
    }

    const candidate = Array.isArray(interview.candidates)
      ? interview.candidates[0]
      : interview.candidates;

    const candidateName = candidate?.full_name || 'Candidate';
    const candidateEmail = candidate?.email;
    const interviewerName = interview.interviewer_name || 'Technical Interviewer';
    const meetLink = interview.meet_link;
    if (!meetLink || interview.status !== 'scheduled') {
      return NextResponse.json({ error: 'Calendar export unavailable.' }, { status: 409 });
    }

    const icsContent = generateIcsInvite({
      eventId: interview.calendar_event_id || `interview-${interview.id}`,
      summary: `Interview: ${candidateName} with ${interviewerName}`,
      description: `Tentative calendar export. This file does not confirm a Google booking or invitation.\nVectorHire Interview\nCandidate: ${candidateName}\nInterviewer: ${interviewerName}\nLink: ${meetLink}`,
      startTime: new Date(interview.scheduled_date),
      durationMinutes: interview.duration_minutes,
      meetLink,
      candidateName,
      candidateEmail,
      interviewerName,
    });

    return new Response(icsContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="interview-${interviewId}.ics"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to generate calendar invite';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
