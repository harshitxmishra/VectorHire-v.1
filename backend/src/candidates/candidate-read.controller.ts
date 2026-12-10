import { BadRequestException, Controller, Get, Header, Headers, Inject, NotFoundException, Param, ParseIntPipe, Query, UnauthorizedException } from '@nestjs/common';
import { readSessionToken } from '@/lib/workspaces/server-access';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CandidateReadRepository, candidateReadQuery } from './candidate-read.repository';

@Controller('candidate-directory')
export class CandidateReadController {
  constructor(@Inject(CandidateReadRepository) private readonly repository: CandidateReadRepository) {}

  private context(access: WorkspaceAccess | undefined, authorization?: string, cookie?: string) {
    const token = readSessionToken(authorization, cookie);
    if (!access || !token) throw new UnauthorizedException('Workspace authentication is required.');
    return { access, token };
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Query() query: unknown,
  ) {
    const context = this.context(access, authorization, cookie);
    const result = candidateReadQuery.safeParse(query);
    if (!result.success) throw new BadRequestException('Invalid candidate filters or pagination.');
    return this.repository.list(context, result.data);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async detail(
    @CurrentUser() access: WorkspaceAccess, @Headers('authorization') authorization: string | undefined,
    @Headers('cookie') cookie: string | undefined, @Param('id', ParseIntPipe) id: number,
  ) {
    const context = this.context(access, authorization, cookie);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('Invalid candidate identifier.');
    const result = await this.repository.detail(context, id);
    if (!result) throw new NotFoundException('Candidate not found.');
    return result;
  }
}
