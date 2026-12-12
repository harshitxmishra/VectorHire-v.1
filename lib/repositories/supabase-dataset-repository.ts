import { supabase } from '@/lib/supabase/client';
import { getVerifiedWorkspaceId } from '@/lib/workspaces/request-context';
import { DatasetUpload } from '@/lib/types';
import {
  DatasetRepository,
  CreateDatasetUploadData,
  AtomicDatasetImportInput,
  AtomicDatasetImportResult,
} from './dataset-repository';

export class SupabaseDatasetRepository implements DatasetRepository {
  async findAll(): Promise<DatasetUpload[]> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('dataset_uploads')
      .select('*')
      .order('created_at', { ascending: false });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query;

    if (error) {
      throw new Error(`Database error fetching dataset uploads: ${error.message}`);
    }

    return data ?? [];
  }

  async findById(id: number): Promise<DatasetUpload | null> {
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('dataset_uploads')
      .select('*')
      .eq('id', id);
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    const { data, error } = await query.maybeSingle();

    if (error) {
      throw new Error(`Database error fetching dataset upload ${id}: ${error.message}`);
    }

    return data;
  }

  async create(input: CreateDatasetUploadData): Promise<DatasetUpload> {
    const workspaceId = await getVerifiedWorkspaceId();
    const { data, error } = await supabase
      .from('dataset_uploads')
      .insert({
        dataset_name: input.dataset_name,
        uploaded_by: input.uploaded_by,
        mode: input.mode,
        total_candidates: input.total_candidates,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Database error creating dataset upload record: ${error.message}`);
    }

    return data;
  }

  async importAtomic(input: AtomicDatasetImportInput): Promise<AtomicDatasetImportResult> {
    if (!input.candidates || input.candidates.length === 0) {
      throw new Error('Candidates list cannot be empty for atomic import');
    }

    const workspaceId = await getVerifiedWorkspaceId();
    const { data, error } = await supabase.rpc('import_dataset_atomic', {
      p_dataset_name: input.dataset_name,
      p_uploaded_by: input.uploaded_by,
      p_mode: input.mode,
      p_candidates: input.candidates,
      ...(workspaceId ? { p_workspace_id: workspaceId } : {}),
    });

    if (error || !data) {
      throw new Error(`Database error during atomic dataset import: ${error?.message ?? 'No import confirmed'}`);
    }
    return data as AtomicDatasetImportResult;
  }
}
