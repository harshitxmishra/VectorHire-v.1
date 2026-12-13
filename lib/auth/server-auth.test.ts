import { describe, it, expect } from 'vitest';
import { requireDestructiveConfirmation, verifyServerAuth } from './server-auth';

describe('requireDestructiveConfirmation', () => {
  it('returns confirmed: true when x-confirm-destructive header is set to true', () => {
    const req = new Request('http://localhost/api/candidates', {
      method: 'DELETE',
      headers: { 'x-confirm-destructive': 'true' },
    });
    const result = requireDestructiveConfirmation(req);
    expect(result.confirmed).toBe(true);
    expect(result.response).toBeUndefined();
  });

  it('rejects with 400 when x-confirm-destructive header is missing or false', () => {
    const reqWithoutHeader = new Request('http://localhost/api/candidates', { method: 'DELETE' });
    const result1 = requireDestructiveConfirmation(reqWithoutHeader);
    expect(result1.confirmed).toBe(false);
    expect(result1.response).toBeDefined();

    const reqWithFalse = new Request('http://localhost/api/candidates', {
      method: 'DELETE',
      headers: { 'x-confirm-destructive': 'false' },
    });
    const result2 = requireDestructiveConfirmation(reqWithFalse);
    expect(result2.confirmed).toBe(false);
  });
});

describe('verifyServerAuth', () => {
  it.each(['development', 'production'] as const)('rejects a client-provided demo identity in %s', async (environment) => {
    const previous = process.env.NODE_ENV;
    Object.assign(process.env, { NODE_ENV: environment });
    try {
      const req = new Request('http://localhost/api/workspace', {
        headers: { 'x-demo-user': '{"role":"owner","email":"fixture@example.test"}' },
      });
      const result = await verifyServerAuth(req);
      expect(result.authorized).toBe(false);
      expect(result.user).toBeNull();
      expect(result.response?.status).toBe(401);
    } finally {
      Object.assign(process.env, { NODE_ENV: previous });
    }
  });
});
