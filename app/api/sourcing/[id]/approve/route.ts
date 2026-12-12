import { NextResponse } from 'next/server';
import { handleProspectApprovalAction } from '@/lib/services/sourcer-agent';
import { verifyServerAuth } from '@/lib/auth/server-auth';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolvedParams = await context.params;
    const prospectId = Number(resolvedParams.id);

    if (!Number.isFinite(prospectId) || prospectId <= 0) {
      return NextResponse.json({ error: 'Invalid prospect ID' }, { status: 400 });
    }

    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action.toUpperCase() : '';

    if (!['APPROVE', 'REJECT', 'IMPORT'].includes(action)) {
      return NextResponse.json(
        { error: 'Action must be one of APPROVE, REJECT, or IMPORT' },
        { status: 400 }
      );
    }

    if (action !== 'REJECT') {
      return NextResponse.json({ error: 'Outreach and importing are paused.' }, { status: 503 });
    }
    const auth = await verifyServerAuth(req);
    if (!auth.authorized || !auth.user) {
      return auth.response ?? NextResponse.json({ error: 'Sign in to reject prospects.' }, { status: 401 });
    }
    const result = await handleProspectApprovalAction({
      prospectId,
      action,
      reviewer: auth.user.id,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Prospect approval action failed:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process approval action' },
      { status: 500 }
    );
  }
}
