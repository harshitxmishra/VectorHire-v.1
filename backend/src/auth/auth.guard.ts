import {
  CanActivate, ConflictException, ExecutionContext, HttpException, Inject, Injectable, ServiceUnavailableException,
} from '@nestjs/common';
import { scopedOperationsAvailable } from '@/lib/workspaces/scoped-runtime';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { WORKSPACE_HEADER, type WorkspaceAccess, isScopedRecruitmentRoute, requiresWorkspaceMutationBearer, workspacePermissionForRequest, type WorkspaceMembership } from '@/lib/workspaces/access';
import { legacyHttpOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import { authorizeWorkspace, readSessionToken, readWorkspaceSelection } from '@/lib/workspaces/server-access';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

export const WORKSPACE_CONTEXT_ROUTE = Symbol('workspace-context-route');
const verifiedRequests = new WeakSet<Request>();

export class WorkspaceSelectionRequired extends ConflictException {
  constructor(readonly workspaces: WorkspaceMembership[]) {
    super('Select a workspace.');
  }
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: WorkspaceAccess }>();
    if (verifiedRequests.has(request)) return true;

    const result = await authorizeWorkspace({
      token: readSessionToken(request.get('authorization'), requiresWorkspaceMutationBearer(request.path, request.method)
        ? undefined : request.get('cookie')),
      workspaceId: readWorkspaceSelection(request.get(WORKSPACE_HEADER), request.query?.choose === '1' ? null : request.get('cookie')),
      permission: workspacePermissionForRequest(request.path, request.method),
    });
    if (!('access' in result)) {
      if (result.status === 409 && result.workspaces) throw new WorkspaceSelectionRequired(result.workspaces);
      throw new HttpException(result.message, result.status);
    }
    const allowed = isScopedRecruitmentRoute(request.path) ? scopedOperationsAvailable() : legacyHttpOperationsAvailable();
    if (!this.reflector.getAllAndOverride<boolean>(WORKSPACE_CONTEXT_ROUTE, targets) && !allowed) {
      throw new ServiceUnavailableException('Recruiting operations are restricted pending workspace data scoping.');
    }

    request.user = result.access;
    verifiedRequests.add(request);
    return true;
  }
}
