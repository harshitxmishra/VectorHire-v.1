import { NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/server-auth';

export async function POST(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) return auth.response ?? NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  return NextResponse.json(
    { error: 'Batch matching is paused until validated results can be stored separately from historical matches. Use individual match previews.' },
    { status: 503 }
  );
}
