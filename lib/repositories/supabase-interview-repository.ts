import { supabase } from '@/lib/supabase/client';
import { getVerifiedWorkspaceId } from '@/lib/workspaces/request-context';
import { Interview } from '@/lib/types';
import {
  InterviewRepository,
  CreateInterviewData,
  UpdateInterviewData,
} from './interview-repository';

export class SupabaseInterviewRepository implements InterviewRepository {
  async findAll(): Promise<Interview[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .select('*, candidates(full_name, email)')
      .order('scheduled_date', { ascending: true });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching interviews: ${error.message}`);
    }
    return (data ?? []).map((record) => ({ ...record, booking_status: 'unverified' }));
  }

  async findById(id: number): Promise<Interview | null> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .select('*, candidates(full_name, email)')
      .eq('id', id);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query.maybeSingle();

    if (error) {
      throw new Error(`Database error fetching interview ${id}: ${error.message}`);
    }
    return data;
  }

  async findByCandidateId(candidateId: number): Promise<Interview[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .select('*, candidates(full_name, email)')
      .eq('candidate_id', candidateId)
      .order('scheduled_date', { ascending: true });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching interviews for candidate ${candidateId}: ${error.message}`);
    }
    return (data ?? []).map((record) => ({ ...record, booking_status: 'unverified' }));
  }

  async create(input: CreateInterviewData): Promise<Interview> {
    const workspaceId = await getVerifiedWorkspaceId();
    const payload = workspaceId ? { ...input, workspace_id: workspaceId } : input;
    const { data, error } = await supabase
      .from('interviews')
      .insert(payload)
      .select('*, candidates(full_name, email)')
      .single();

    if (error) {
      throw new Error(`Database error creating interview: ${error.message}`);
    }
    return data;
  }

  async updateStatus(id: number, status: 'completed' | 'cancelled'): Promise<Interview> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .update({ status })
      .eq('id', id)
      .eq('status', 'scheduled');
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query
      .select('*, candidates(full_name, email)')
      .single();

    if (error) {
      throw new Error(`Database error updating interview ${id} status: ${error.message}`);
    }
    return data;
  }

  async update(id: number, input: UpdateInterviewData): Promise<Interview> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .update(input)
      .eq('id', id);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query
      .select('*, candidates(full_name, email)')
      .single();

    if (error) {
      throw new Error(`Database error updating interview ${id}: ${error.message}`);
    }
    return data;
  }

  async delete(id: number): Promise<void> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('interviews')
      .delete()
      .eq('id', id);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { error } = await query;

    if (error) {
      throw new Error(`Database error deleting interview ${id}: ${error.message}`);
    }
  }
}
