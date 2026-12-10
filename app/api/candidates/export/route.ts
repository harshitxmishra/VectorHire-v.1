import { NextResponse } from "next/server";
import Papa from "papaparse";
import { getCandidates } from "@/lib/services/candidate-service";

import { verifyServerAuth } from "@/lib/auth/server-auth";

export async function GET(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) return auth.response ?? NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const candidates = await getCandidates();
    const csv = Papa.unparse(candidates.map((candidate) => ({
      id: candidate.id,
      full_name: candidate.full_name,
      email: candidate.email,
      college: candidate.college,
      branch: candidate.branch,
      recorded_pipeline_stage: candidate.status,
      validated_ai_score: candidate.ai_score,
      intelligence_status: candidate.intelligence_status,
    })), { escapeFormulae: true });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="candidates-export-${Date.now()}.csv"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export candidates.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
