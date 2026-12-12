import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import type { WorkspaceAccess } from '@/lib/workspaces/access';
import { runWithWorkspace } from '@/lib/workspaces/request-context';

@Injectable()
export class WorkspaceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { user } = context.switchToHttp().getRequest<{ user?: WorkspaceAccess }>();
    if (!user) return next.handle();
    return new Observable((subscriber) =>
      runWithWorkspace(user.workspaceId, () => next.handle().subscribe(subscriber)));
  }
}
