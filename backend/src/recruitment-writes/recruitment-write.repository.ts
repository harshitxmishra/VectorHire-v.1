import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { workspaceReadClient, type WorkspaceReadContext } from '../common/workspace-read-client';

export type EditResource = 'candidate' | 'job' | 'dataset';
export type RecruitmentOperation =
  | 'candidate.create' | 'candidate.update' | 'candidate.status' | 'candidate.archive'
  | 'job.create' | 'job.update' | 'job.archive'
  | 'dataset.import' | 'dataset.archive' | 'candidate.bulk_status' | 'candidate.bulk_tests' | 'approval.create';

const positive = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const count = z.number().int().nonnegative().max(500);
const writeReceipt = z.object({ id: positive, record_version: positive });
const snapshot = writeReceipt.extend({ archived_at: z.iso.datetime({ offset: true }).nullable() });
const snapshots = {
  candidate: snapshot.extend({
    full_name: z.string(), email: z.string(), college: z.string().nullable(), branch: z.string().nullable(),
    cgpa: z.number().nullable(), github: z.string().nullable(), status: z.string(),
    test_code: z.number().nullable(), test_la: z.number().nullable(),
  }),
  job: snapshot.extend({ title: z.string(), requirements: z.string() }),
  dataset: snapshot.extend({ dataset_name: z.string(), total_candidates: z.number().int().nonnegative() }),
};
const approvalReceipt = z.object({
  approval_id: z.uuid(), candidate_id: positive, candidate_version: positive,
  action: z.enum(['assessment','outreach','calendar','offer']),
  expires_at: z.iso.datetime({ offset: true }), state: z.literal('approved'),
});
const bulkReceipt = z.object({ rows: z.array(writeReceipt).min(1).max(100), total: count })
  .refine(({ rows, total }) => rows.length === total);

@Injectable()
export class RecruitmentWriteRepository {
  private readonly logger = new Logger(RecruitmentWriteRepository.name);

  private fail(operation: string, code: string): never {
    if (code === '42501') throw new ForbiddenException('Workspace write permission denied.');
    if (code === 'P0002') throw new NotFoundException('Recruitment resource unavailable.');
    if (code === '40001') throw new ConflictException('The record changed since review. Refresh and try again.');
    if (code === '23505') throw new ConflictException('A record, request identifier, or approval conflicts with an existing one.');
    if (['22023', '22001', '22P02', '23502', '23503', '23514'].includes(code)) {
      throw new BadRequestException('The requested recruitment operation is invalid.');
    }
    this.logger.warn({ event: 'recruitment_write_failed', operation, code: /^[A-Z0-9]{5}$/.test(code) ? code : 'SHAPE' });
    throw new ServiceUnavailableException('The system could not confirm the operation. Retry with the same request identifier.');
  }

  async snapshot(context: WorkspaceReadContext, resource: EditResource, id: number) {
    const { data, error } = await workspaceReadClient(context).rpc('recruitment_edit_snapshot_v1', { resource, target: id });
    if (error) this.fail('snapshot', error.code);
    const parsed = snapshots[resource].safeParse(data);
    if (!parsed.success || parsed.data.id !== id) this.fail('snapshot', 'SHAPE');
    return parsed.data;
  }

  async execute(context: WorkspaceReadContext, operation: RecruitmentOperation, requestId: string,
    payload: Record<string, unknown>, id: number | null = null, version: number | null = null) {
    const { data, error } = await workspaceReadClient(context).rpc('recruitment_write_v1', {
      op: operation, request_id: requestId, target: id, expected_version: version, payload,
    });
    if (error) this.fail(operation, error.code);
    const contract = operation === 'dataset.import' ? writeReceipt.extend({ total_candidates: count.positive() })
      : operation === 'dataset.archive' ? writeReceipt.extend({ archived_candidates: count })
      : operation === 'approval.create' ? approvalReceipt
      : operation === 'candidate.bulk_status' || operation === 'candidate.bulk_tests' ? bulkReceipt
      : writeReceipt;
    const parsed = contract.safeParse(data);
    if (!parsed.success) this.fail(operation, 'SHAPE');
    if (id !== null && ('id' in parsed.data ? parsed.data.id !== id : 'candidate_id' in parsed.data && parsed.data.candidate_id !== id)) {
      this.fail(operation, 'SHAPE');
    }
    return parsed.data;
  }
}
