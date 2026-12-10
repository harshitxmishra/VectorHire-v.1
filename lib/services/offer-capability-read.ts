import { createHash } from 'node:crypto';
import { localPrivateClient } from '@/lib/supabase/local-private-client';
import { renderOfferDocumentHtml, verifyOfferToken } from '@/lib/services/offer-letter-service';
import type { OfferCapabilityDetails } from '@/lib/repositories/sensitive-read-contract';
import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';

function offerDetails(input: unknown): OfferCapabilityDetails | null {
  if (!input || typeof input !== 'object') return null;
  const { candidateName, roleTitle, annualSalary, currency, startDate, expirationDate, status } =
    input as Record<string, unknown>;
  if (typeof candidateName !== 'string' || !candidateName || typeof roleTitle !== 'string' || !roleTitle
    || typeof annualSalary !== 'number' || !Number.isFinite(annualSalary) || annualSalary < 0
    || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)
    || typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isFinite(Date.parse(startDate))
    || typeof expirationDate !== 'string' || !Number.isFinite(Date.parse(expirationDate))
    || (status !== 'sent' && status !== 'accepted' && status !== 'declined')) return null;

  return { candidateName, roleTitle, annualSalary, currency, startDate, expirationDate, status };
}

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function unavailable(status: 400 | 404 | 409 | 503): Response {
  const message = {
    400: 'Invalid offer response.', 404: 'Offer not available.', 409: 'An offer response is already recorded.',
    503: 'Offer service is temporarily unavailable.',
  }[status];
  return Response.json({ error: message },
    { status, headers: privateHeaders });
}

export async function handleOfferCapabilityRead(token: string | null, document: boolean): Promise<Response> {
  if (!legacyOperationsAvailable()) return unavailable(503);
  if (!token || token.length > 512 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return unavailable(404);
  const verification = verifyOfferToken(token);
  if (!verification.valid || !verification.payload) return unavailable(404);

  try {
    const { client } = localPrivateClient();
    const { candidateId, offerId } = verification.payload;
    // The indexed candidate reference narrows lookup; the exact token digest
    // binds the signed request to the original durable offer without transmitting the token.
    const { data, error } = await client.rpc('t2c_read_offer_capability_v1', {
      p_candidate: candidateId, p_offer: offerId ?? null, p_digest: createHash('sha256').update(token).digest('hex'),
    });
    if (error) return unavailable(error.code === 'P0002' ? 404 : 503);
    const offer = offerDetails(data);
    if (!offer) return unavailable(503);
    if (Math.min(Date.parse(offer.expirationDate), verification.payload.exp * 1000) <= Date.now()) {
      return unavailable(404);
    }
    if (!document) return Response.json(offer, { headers: privateHeaders });

    return new Response(renderOfferDocumentHtml({ ...offer, canRespond: false }), {
      headers: {
        ...privateHeaders,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="offer-letter.html"',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return unavailable(503);
  }
}

export async function handleOfferCapabilityResponse(token: string | null, request: Request): Promise<Response> {
  if (!legacyOperationsAvailable()) return unavailable(503);
  if (!token || token.length > 512 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return unavailable(404);
  const verification = verifyOfferToken(token);
  if (!verification.valid || !verification.payload) return unavailable(404);
  const body = await request.text().catch(() => '');
  if (body.length > 8192) return unavailable(400);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return unavailable(400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return unavailable(400);
  const { action, reason } = input as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'action' && key !== 'reason')
    || (action !== 'accept' && action !== 'decline')
    || (reason !== undefined && (action !== 'decline' || typeof reason !== 'string' || reason.length > 1000))) {
    return unavailable(400);
  }

  try {
    const { client } = localPrivateClient();
    const { candidateId, offerId } = verification.payload;
    const { data, error } = await client.rpc('record_offer_response_v1', {
      p_candidate: candidateId, p_offer: offerId ?? null, p_digest: createHash('sha256').update(token).digest('hex'),
      p_action: action, p_reason: reason ?? null,
    });
    if (error?.code === 'P0002') return unavailable(404);
    if (error?.code === '23514') return unavailable(409);
    if (error) return unavailable(503);
    const expected = action === 'accept' ? 'accepted' : 'declined';
    if (data?.status !== expected) return unavailable(503);
    return Response.json({ status: expected }, { headers: privateHeaders });
  } catch {
    return unavailable(503);
  }
}
