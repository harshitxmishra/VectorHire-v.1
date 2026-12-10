import { NextResponse } from 'next/server';
import { OFFER_ISSUANCE_RESTRICTED } from '@/lib/services/offer-letter-service';

export async function POST() {
  return NextResponse.json({ status: 'failed', error: OFFER_ISSUANCE_RESTRICTED }, { status: 503 });
}
