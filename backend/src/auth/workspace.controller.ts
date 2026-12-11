import { Controller, Get, Header, SetMetadata } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { WORKSPACE_CONTEXT_ROUTE } from './auth.guard';
import type { AuthUser } from './auth.types';

@Controller('workspace')
export class WorkspaceController {
  @Get()
  @Header('Cache-Control', 'no-store')
  @SetMetadata(WORKSPACE_CONTEXT_ROUTE, true)
  getWorkspace(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
