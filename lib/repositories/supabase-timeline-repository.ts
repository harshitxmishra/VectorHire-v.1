import { supabase } from '@/lib/supabase/client';
import { getVerifiedWorkspaceId } from '@/lib/workspaces/request-context';
import { TimelineEvent } from '@/lib/types';
import {
  TimelineRepository,
  CreateTimelineEventData,
} from './timeline-repository';

const recordedEvents: Record<string, { display_label: string; details: string }> = {
  ai_evaluated: {
    display_label: 'Evaluation recorded',
    details: 'Open current validated intelligence to review.',
  },
  github_analyzed: {
    display_label: 'GitHub analysis recorded',
    details: 'Review a current collection for evidence.',
  },
  jd_matched: { display_label: 'Historical match recorded', details: 'Match result unverified.' },
  assessment_sent: { display_label: 'Assessment attempt recorded', details: 'Delivery unverified.' },
  email_sent: { display_label: 'Communication attempt recorded', details: 'Delivery unverified.' },
  offer_sent: { display_label: 'Offer activity recorded', details: 'Delivery unverified.' },
  offer_extended: { display_label: 'Offer activity recorded', details: 'Delivery unverified.' },
  offer_accepted: { display_label: 'Acceptance recorded', details: 'Historical outcome unverified.' },
  offer_declined: { display_label: 'Decline recorded', details: 'Historical outcome unverified.' },
  interview_scheduled: { display_label: 'Interview recorded', details: 'Google booking and invitations unverified.' },
};

function projectTimelineEvent(event: TimelineEvent): TimelineEvent {
  return Object.prototype.hasOwnProperty.call(recordedEvents, event.event_type)
    ? { ...event, ...recordedEvents[event.event_type] }
    : event;
}

export class SupabaseTimelineRepository implements TimelineRepository {
  async findByCandidateId(candidateId: number): Promise<TimelineEvent[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('candidate_timeline')
      .select('*')
      .eq('candidate_id', candidateId)
      .order('created_at', { ascending: true });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching timeline for candidate ${candidateId}: ${error.message}`);
    }
    return (data ?? []).map(projectTimelineEvent);
  }

  async create(input: CreateTimelineEventData): Promise<TimelineEvent> {
    const workspaceId = await getVerifiedWorkspaceId();
    const { data, error } = await supabase
      .from('candidate_timeline')
      .insert({
        candidate_id: input.candidate_id,
        event_type: input.event_type,
        details: input.details ?? null,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Database error creating timeline event: ${error.message}`);
    }
    return data;
  }

  async findDistinctCandidateIdsByEventType(eventType: string): Promise<number[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('candidate_timeline')
      .select('candidate_id')
      .eq('event_type', eventType);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching candidates for event type ${eventType}: ${error.message}`);
    }
    return (data ?? []).map((row) => row.candidate_id);
  }

  async findRecent(limit: number = 20): Promise<TimelineEvent[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('candidate_timeline')
      .select('*, candidates:candidate_id(full_name, email)')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching recent timeline events: ${error.message}`);
    }
    return (data ?? []).map(projectTimelineEvent);
  }
}
