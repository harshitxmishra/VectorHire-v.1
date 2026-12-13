import { Interview } from '@/lib/types';
import { InterviewRepository } from '@/lib/repositories/interview-repository';
import { SupabaseInterviewRepository } from '@/lib/repositories/supabase-interview-repository';
import { CandidateRepository } from '@/lib/repositories/candidate-repository';
import { SupabaseCandidateRepository } from '@/lib/repositories/supabase-candidate-repository';
import { logTimelineEvent } from '@/lib/services/timeline-service';
import { createCalendarEvent, deleteCalendarEvent } from '@/lib/services/calendar-service';

const defaultInterviewRepository: InterviewRepository = new SupabaseInterviewRepository();
const defaultCandidateRepository: CandidateRepository = new SupabaseCandidateRepository();

export async function getInterviews(
  repo: InterviewRepository = defaultInterviewRepository
): Promise<Interview[]> {
  return repo.findAll();
}

export async function getInterviewsByCandidateId(
  candidateId: number,
  repo: InterviewRepository = defaultInterviewRepository
): Promise<Interview[]> {
  return repo.findByCandidateId(candidateId);
}

export interface CreateInterviewInput {
  candidate_id: number;
  interviewer_name: string;
  scheduled_date: string;
  duration_minutes: number;
}

export async function createInterview(
  input: CreateInterviewInput,
  repo: InterviewRepository = defaultInterviewRepository,
  candidateRepo: CandidateRepository = defaultCandidateRepository
): Promise<Interview> {
  const candidate = await candidateRepo.findById(input.candidate_id);
  if (!candidate) {
    throw new Error('Candidate not found.');
  }

  const { calendarEventId, meetLink } = await createCalendarEvent({
    candidateName: candidate.full_name,
    interviewerName: input.interviewer_name,
    startTime: new Date(input.scheduled_date),
    durationMinutes: input.duration_minutes,
  });

  const interview = await repo.create({
    ...input,
    calendar_event_id: calendarEventId,
    meet_link: meetLink,
  });

  if (!interview?.id || interview.calendar_event_id !== calendarEventId) {
    throw new Error('Interview record could not be confirmed. Refresh before retrying.');
  }
  await logTimelineEvent(input.candidate_id, 'interview_recorded', 'Local interview and alternative meeting link recorded.');

  return interview;
}

export async function updateInterviewStatus(
  id: number,
  status: 'completed' | 'cancelled',
  repo: InterviewRepository = defaultInterviewRepository,
  _candidateRepo: CandidateRepository = defaultCandidateRepository
): Promise<Interview> {
  if (status !== 'completed' && status !== 'cancelled') throw new Error('Invalid interview status.');
  const existing = await repo.findById(id);
  if (!existing) throw new Error('Interview not found.');
  if (existing.status === status) return existing;
  if (existing.status !== 'scheduled') throw new Error('Only scheduled interviews can be changed.');
  if (status === 'cancelled' && existing.calendar_event_id) {
    await deleteCalendarEvent(existing.calendar_event_id);
  }
  const interview = await repo.updateStatus(id, status);
  if (interview?.id !== id || interview.status !== status) throw new Error('Interview update could not be confirmed.');
  await logTimelineEvent(interview.candidate_id, `interview_${status}`);

  return interview;
}
