import { handleOfferCapabilityRead } from '@/lib/services/offer-capability-read';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  return handleOfferCapabilityRead((await params).token, true);
}
