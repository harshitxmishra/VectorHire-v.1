import crypto from 'crypto';
import { getAppUrl } from '@/lib/utils/url';

/**
 * Generates a clean, slugified, secure room identifier for fallback meeting links.
 */
export function generateDeterministicMeetingLink(candidateName: string, interviewId?: number | string): string {
  const sanitized = candidateName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 24);
  const hash = crypto.randomBytes(4).toString('hex');
  const idPart = interviewId ? `int${interviewId}-` : '';
  return `https://meet.jit.si/vectorhire-${idPart}${sanitized}-${hash}`;
}

export interface CreateCalendarEventInput {
  candidateName: string;
  candidateEmail?: string;
  interviewerName: string;
  interviewerEmail?: string;
  startTime: Date;
  durationMinutes: number;
  interviewId?: number;
}

export interface CalendarEventResult {
  bookingStatus: 'local_alternative';
  calendarEventId: string;
  meetLink: string;
  icsDownloadUrl: string;
  icsContent: string;
}

/**
 * Generates RFC 5545 iCalendar (.ics) string.
 */
export function generateIcsInvite(input: {
  eventId: string;
  summary: string;
  description: string;
  startTime: Date;
  durationMinutes: number;
  meetLink: string;
  candidateName: string;
  candidateEmail?: string;
  interviewerName: string;
  interviewerEmail?: string;
}): string {
  const {
    eventId,
    summary,
    description,
    startTime,
    durationMinutes,
    meetLink,
    candidateName,
    candidateEmail = 'candidate@vectorhire.ai',
    interviewerName,
    interviewerEmail = 'interviewer@vectorhire.ai',
  } = input;

  const endTime = new Date(startTime.getTime() + durationMinutes * 60_000);

  const formatIcsDate = (date: Date): string => {
    return date
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  };

  const dtStamp = formatIcsDate(new Date());
  const dtStart = formatIcsDate(startTime);
  const dtEnd = formatIcsDate(endTime);

  const icsText = (value: string) => value.replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, (character) => `\\${character}`);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VectorHire//Candidate Interview Schedule//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${icsText(eventId)}@vectorhire.ai`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(`${description} Meeting Link: ${meetLink}`)}`,
    `LOCATION:${icsText(meetLink)}`,
    'STATUS:TENTATIVE',
    'SEQUENCE:0',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export async function createCalendarEvent(
  input: CreateCalendarEventInput
): Promise<CalendarEventResult> {
  // Google writes are paused until booking attempts can be persisted and reconciled.
  const calendarEventId = `vh-${crypto.randomUUID()}`;
  const meetLink = generateDeterministicMeetingLink('interview', input.interviewId);

  const appUrl = getAppUrl();
  const icsDownloadUrl = input.interviewId
    ? `${appUrl}/api/interviews/${input.interviewId}/calendar.ics`
    : `${appUrl}/api/interviews/calendar.ics?eventId=${calendarEventId}`;

  const icsContent = generateIcsInvite({
    eventId: calendarEventId,
    summary: `Technical Interview: ${input.candidateName} & ${input.interviewerName}`,
    description: `VectorHire technical interview.\nCandidate: ${input.candidateName}\nInterviewer: ${input.interviewerName}\nJoin URL: ${meetLink}`,
    startTime: input.startTime,
    durationMinutes: input.durationMinutes,
    meetLink,
    candidateName: input.candidateName,
    candidateEmail: input.candidateEmail,
    interviewerName: input.interviewerName,
    interviewerEmail: input.interviewerEmail,
  });

  return {
    bookingStatus: 'local_alternative',
    calendarEventId,
    meetLink,
    icsDownloadUrl,
    icsContent,
  };
}

export async function deleteCalendarEvent(calendarEventId: string): Promise<void> {
  if (!calendarEventId.startsWith('vh-')) {
    throw new Error('Google Calendar cancellation is paused. Reconcile the external event before updating this interview.');
  }
}
