import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';
import { asyncJobStatus, type DatasetJobRequest } from './async-jobs.contract';

function parseStatus(data: unknown, error: { code: string } | null) {
  if (error) {
    switch (error.code) {
      case '22023': throw new BadRequestException('Invalid asynchronous job request.');
      case '42501': throw new ForbiddenException('Workspace permission required.');
      case '23505': throw new ConflictException('This request identifier is already in use.');
      case '23514': throw new ConflictException('This job cannot be cancelled.');
      default: throw new ServiceUnavailableException('Asynchronous job storage is unavailable.');
    }
  }

  if (data == null) throw new NotFoundException('Asynchronous job not found.');
  const status = asyncJobStatus.safeParse(data);
  if (!status.success) throw new ServiceUnavailableException('Asynchronous job status is unavailable.');
  return status.data;
}

@Injectable()
export class AsyncJobsService {
  async submitDataset(context: WorkspaceReadContext, input: DatasetJobRequest) {
    const { data, error } = await workspaceReadClient(context).rpc('enqueue_dataset_job_v1', {
      p_request: input.idempotencyKey,
      p_input: input.input,
    });
    return parseStatus(data, error);
  }

  async status(context: WorkspaceReadContext, id: string) {
    const { data, error } = await workspaceReadClient(context).rpc('get_async_job_v1', { p_id: id });
    return parseStatus(data, error);
  }

  async submitted(context: WorkspaceReadContext, key: string) {
    const { data, error } = await workspaceReadClient(context).rpc('get_async_submission_v1', { p_request: key });
    return parseStatus(data, error);
  }

  async cancel(context: WorkspaceReadContext, id: string) {
    const { data, error } = await workspaceReadClient(context).rpc('cancel_async_job_v1', { p_id: id });
    return parseStatus(data, error);
  }
}
