import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/offer-access/route';
import { generateOfferToken } from '@/lib/services/offer-letter-service';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/local-private-client', () => ({ localPrivateClient: () => ({ client: { rpc } }) }));

beforeEach(() => {
  rpc.mockReset();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VECTORHIRE_LOCAL_FIXTURES', 'true');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('OFFER_SIGNING_SECRET', 'synthetic-offer-secret');
});
afterEach(() => vi.unstubAllEnvs());

it('does not look up missing, malformed or expired offer tokens or accept cookie credentials', async () => {
  const expired = generateOfferToken(10, 21, -1);
  for (const token of ['', 'invalid', expired]) {
    const response = await GET(new Request('http://localhost/api/offer-access', { headers: { Authorization: `Bearer ${token}` } }));
    expect(response.status).toBe(404);
  }
  const response = await POST(new Request('http://localhost/api/offer-access', {
    method: 'POST', headers: { cookie: 'offer=synthetic' }, body: JSON.stringify({ action: 'accept' }),
  }));
  expect(response.status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it('validates durable acknowledgments and keeps a capability response restricted in production', async () => {
  const token = generateOfferToken(10, 21);
  const submit = () => POST(new Request('http://localhost/api/offer-access', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'accept' }),
  }));
  rpc.mockResolvedValueOnce({ data: { status: 'sent' }, error: null });
  expect((await submit()).status).toBe(503);
  rpc.mockResolvedValueOnce({ data: { status: 'accepted' }, error: null });
  const confirmed = await submit();
  expect(confirmed.status).toBe(200);
  expect(confirmed.headers.get('Cache-Control')).toBe('private, no-store');
  expect(await confirmed.json()).toEqual({ status: 'accepted' });
  expect(rpc).toHaveBeenLastCalledWith('record_offer_response_v1', {
    p_candidate: 10, p_offer: 21, p_digest: expect.stringMatching(/^[0-9a-f]{64}$/), p_action: 'accept', p_reason: null,
  });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
  vi.stubEnv('NODE_ENV', 'production');
  expect((await submit()).status).toBe(503);
  expect(rpc).toHaveBeenCalledTimes(2);
});
