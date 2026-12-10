import { handleOfferCapabilityRead, handleOfferCapabilityResponse } from '@/lib/services/offer-capability-read';

function bearer(request: Request) {
  return /^Bearer ([^\s,]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? null;
}

export function GET(request: Request): Promise<Response> {
  const document = new URL(request.url).searchParams.get('document') === '1';
  return handleOfferCapabilityRead(bearer(request), document);
}

export function POST(request: Request): Promise<Response> {
  return handleOfferCapabilityResponse(bearer(request), request);
}
