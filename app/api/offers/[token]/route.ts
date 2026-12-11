import { handleOfferCapabilityRead, handleOfferCapabilityResponse } from '@/lib/services/offer-capability-read';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return handleOfferCapabilityRead((await params).token, false);
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return handleOfferCapabilityResponse((await params).token, request);
}
