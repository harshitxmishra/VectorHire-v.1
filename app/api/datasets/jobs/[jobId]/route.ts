import { NextResponse } from "next/server";
import { verifyServerAuth } from "@/lib/auth/server-auth";

export async function GET(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) {
    return auth.response!;
  }

  return NextResponse.json({ error: 'Dataset job not found.' }, { status: 404 });
}
