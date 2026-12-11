import { WorkspaceController } from './workspace.controller';
import { Module, Global } from '@nestjs/common';
import { SupabaseAuthGuard } from './auth.guard';
import { DestructiveConfirmationGuard } from '../common/guards/destructive-confirmation.guard';

@Global()
@Module({
  controllers: [WorkspaceController],
  providers: [SupabaseAuthGuard, DestructiveConfirmationGuard],
  exports: [SupabaseAuthGuard, DestructiveConfirmationGuard],
})
export class AuthModule {}
