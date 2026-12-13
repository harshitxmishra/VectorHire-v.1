import { NextResponse } from 'next/server';

export function POST() {
  return NextResponse.json({ error: 'The synthetic demo is available at /preview.' }, { status: 410 });
}
