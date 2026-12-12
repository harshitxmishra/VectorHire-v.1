import { afterEach, describe, expect, it, vi } from 'vitest';
import { Controller, Get } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { getVerifiedWorkspaceId } from '@/lib/workspaces/request-context';
import { WorkspaceInterceptor } from '../../src/auth/workspace.interceptor';
import { AuthModule } from '../../src/auth/auth.module';
import { SupabaseAuthGuard } from '../../src/auth/auth.guard';
import { GlobalExceptionFilter } from '../../src/common/filters/http-exception.filter';

@Controller('candidates')
class SyntheticLegacyController {
  @Get()
  async list() {
    return { scope: await getVerifiedWorkspaceId() };
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Nest workspace HTTP contract', () => {
  it('returns verified choices and applies the selected workspace to the request', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-client');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-server');

    const userId = '11111111-1111-4111-8111-111111111111';
    const first = '22222222-2222-4222-8222-222222222222';
    const second = '33333333-3333-4333-8333-333333333333';
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input));
      if (url.pathname === '/auth/v1/user') {
        return Response.json({ id: userId, user_metadata: { role: 'owner' } });
      }
      if (url.pathname === '/rest/v1/workspace_memberships') {
        expect(url.searchParams.get('user_id')).toBe('eq.' + userId);
        return Response.json([
          { workspace_id: first, role: 'viewer', workspace: { name: 'First fixture' } },
          { workspace_id: second, role: 'recruiter', workspace: { name: 'Second fixture' } },
        ].filter((row) => !url.searchParams.has('workspace_id') || url.searchParams.get('workspace_id') === 'eq.' + row.workspace_id));
      }
      throw new Error('Unexpected synthetic endpoint');
    }));

    const module = await Test.createTestingModule({
      imports: [AuthModule],
      controllers: [SyntheticLegacyController],
      providers: [
        { provide: APP_GUARD, useClass: SupabaseAuthGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: WorkspaceInterceptor },
      ],
    }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    try {
      const api = request(app.getHttpServer());
      const path = '/api/v1/workspace';
      const token = 'Bearer synthetic-session';
      await api.get(path).expect(401);
      const options = await api.get(path).set('Authorization', token).expect(409);
      expect(options.body.workspaces).toMatchObject([{ id: first }, { id: second }]);

      const selected = await api.get(path)
        .set('Authorization', token).set('x-workspace-id', first).set('x-demo-role', 'owner').expect(200);
      expect(selected.body).toMatchObject({ id: userId, workspaceId: first, role: 'viewer' });
      expect(selected.headers['cache-control']).toBe('no-store');

      await api.get(path).set('Authorization', token).set('x-workspace-id', userId).expect(403);
      await api.get('/api/v1/candidates').set('Authorization', token).set('x-workspace-id', first).expect(200, { scope: first });
    } finally {
      await app.close();
    }
  }, 15000);
});
