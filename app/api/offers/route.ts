import { NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';
import { createOfferLetter } from '@/lib/services/offer-letter-service';
import { runWithWorkspace } from '@/lib/workspaces/request-context';

export async function POST(request: Request) {
  const auth = await verifyServerAuth(request, 'recruitment:write');
  if (!auth.authorized) return auth.response;

  const body = await request.json().catch(() => null);
  const roleTitle = typeof body?.roleTitle === 'string' ? body.roleTitle.trim() : '';
  const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : 'USD';
  const startDate = typeof body?.startDate === 'string' ? body.startDate : '';
  const parsedDate = new Date(startDate);
  const expirationDays = body?.expirationDays ?? 7;
  if (!Number.isSafeInteger(body?.candidateId) || body.candidateId <= 0 || !roleTitle || roleTitle.length > 150
    || typeof body.annualSalary !== 'number' || !Number.isFinite(body.annualSalary) || body.annualSalary <= 0 || body.annualSalary > 1e9
    || !/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)
    || !Number.isFinite(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== startDate
    || !Number.isInteger(expirationDays) || expirationDays < 1 || expirationDays > 30) {
    return NextResponse.json({ error: 'Enter valid offer terms and a response window between 1 and 30 days.' }, { status: 400 });
  }

  try {
    const result = await runWithWorkspace(auth.user.workspaceId, () => createOfferLetter({
      candidateId: body.candidateId, roleTitle, annualSalary: body.annualSalary, currency, startDate, expirationDays,
    }, auth.user.workspaceName, body.sendEmail === true));
    if (!result) return NextResponse.json({ error: 'Candidate not found.' }, { status: 404 });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not confirm the offer. Resubmitting the same terms is safe.' }, { status: 503 });
  }
}
