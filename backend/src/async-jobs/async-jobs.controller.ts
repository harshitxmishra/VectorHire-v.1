import {
  BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, UnauthorizedException,
} from '@nestjs/common';
import { readSessionToken } from '@/lib/workspaces/server-access';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { WorkspaceReadContext } from '../common/workspace-read-client';
import { datasetJobRequest } from './async-jobs.contract';
import { AsyncJobsService } from './async-jobs.service';

function workspaceContext(access: WorkspaceAccess | undefined, authorization?: string, cookie?: string): WorkspaceReadContext {
  const token = readSessionToken(authorization, cookie);
  if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
  return { access, token };
}

@Controller('async-jobs')
export class AsyncJobsController {
  constructor(@Inject(AsyncJobsService) private readonly jobs: AsyncJobsService) {}

  @Post('dataset-import')
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  dataset(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string, @Body() body: unknown,
  ) {
    const context = workspaceContext(access, authorization);
    const request = datasetJobRequest.safeParse(body);
    if (!request.success) throw new BadRequestException('Invalid dataset job request.');
    return this.jobs.submitDataset(context, request.data);
  }

  @Get('by-request/:key')
  @Header('Cache-Control', 'private, no-store')
  submitted(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string,
    @Headers('cookie') cookie: string, @Param('key', ParseUUIDPipe) key: string,
  ) {
    return this.jobs.submitted(workspaceContext(access, authorization, cookie), key);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  status(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string,
    @Headers('cookie') cookie: string, @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.jobs.status(workspaceContext(access, authorization, cookie), id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  cancel(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string, @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.jobs.cancel(workspaceContext(access, authorization), id);
  }
}
