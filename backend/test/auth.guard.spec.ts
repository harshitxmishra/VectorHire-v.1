import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ExecutionContext, BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseAuthGuard } from '../src/auth/auth.guard';
import { DestructiveConfirmationGuard } from '../src/common/guards/destructive-confirmation.guard';

describe('SupabaseAuthGuard & DestructiveConfirmationGuard', () => {
  let guard: SupabaseAuthGuard;
  let destructiveGuard: DestructiveConfirmationGuard;
  let reflector: Reflector;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new SupabaseAuthGuard(reflector);
    destructiveGuard = new DestructiveConfirmationGuard();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.restoreAllMocks();
  });

  function createMockExecutionContext(headers: Record<string, string> = {}, isPublic = false, path = '/api/v1/candidates', method = 'GET'): ExecutionContext {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(isPublic);
    const req: any = {
      headers,
      path,
      method,
      get: (name: string) => headers[name],
    };
    return {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => ({}),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
  }

  it('should allow public endpoints without authentication', async () => {
    const context = createMockExecutionContext({}, true);
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should reject unauthenticated requests in production with 401 Unauthorized', async () => {
    process.env.NODE_ENV = 'production';
    const context = createMockExecutionContext({});

    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 401 });
  });

  it('should NOT trust client-supplied role or workspace headers in production', async () => {
    process.env.NODE_ENV = 'production';
    const context = createMockExecutionContext({
      'x-demo-user': '{"role":"SuperAdmin","id":"fake"}',
      'x-demo-role': 'Admin Workspace',
    });

    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 401 });
  });

  it('denies unauthenticated development requests', async () => {
    process.env.NODE_ENV = 'development';
    await expect(guard.canActivate(createMockExecutionContext())).rejects.toMatchObject({ status: 401 });
  });

  it('rejects cookie-only versioned writes before contacting the identity provider', async () => {
    for (const path of ['/API/V1/Recruitment-Writes/jobs/', '/api/v1/sensitive-reads/candidate-export', '/api/v1/async-jobs/dataset-import']) {
      const context = createMockExecutionContext({ cookie: 'sb-access-token=synthetic' }, false, path, 'POST');
      await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 401, message: 'A valid session is required.' });
    }
  });

  it('should enforce x-confirm-destructive header on destructive operations', () => {
    const contextWithoutHeader = createMockExecutionContext({});
    expect(() => destructiveGuard.canActivate(contextWithoutHeader)).toThrow(BadRequestException);

    const contextWithHeader = createMockExecutionContext({
      'x-confirm-destructive': 'true',
    });
    expect(destructiveGuard.canActivate(contextWithHeader)).toBe(true);
  });
});
