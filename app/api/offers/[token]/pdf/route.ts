import { NextResponse } from 'next/server';
import { getOfferByToken, renderOfferDocumentHtml } from '@/lib/services/offer-letter-service';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const { offer, isExpired, workspaceName } = await getOfferByToken(token);
    if (isExpired) return NextResponse.json({ error: 'Offer has expired.' }, { status: 410 });

    const candidateName =
      (Array.isArray(offer.candidates) ? offer.candidates[0]?.full_name : offer.candidates?.full_name) ||
      'Candidate';

    const html = renderOfferDocumentHtml({
      candidateName,
      roleTitle: offer.role_title,
      annualSalary: Number(offer.annual_salary),
      currency: offer.currency,
      startDate: offer.start_date,
      expirationDate: offer.expiration_date,
      workspaceName,
    });

    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'inline; filename="offer-letter.html"',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Offer not found';
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
