import { verifyServerAuth } from '@/lib/auth/server-auth';
import { historicalProspect } from '@/lib/services/prospect-intelligence';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/client';
import { runSourcerAgent } from '@/lib/services/sourcer-agent';

export async function GET(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) return auth.response ?? NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const jdId = searchParams.get('job_description_id');

    const { getVerifiedWorkspaceId } = await import('@/lib/workspaces/request-context');
    const workspaceId = await getVerifiedWorkspaceId();
    let query = supabase
      .from('sourced_prospects')
      .select('*')
      .order('created_at', { ascending: false });
    if (workspaceId) {
      query = query.eq('workspace_id', workspaceId);
    }

    if (jdId) {
      query = query.eq('job_description_id', Number(jdId));
    }

    const { data, error } = await query;

    if (error) throw error;
    return NextResponse.json((data ?? []).map(historicalProspect));
  } catch {
    return NextResponse.json({ error: 'Sourced prospects unavailable.' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const auth = await verifyServerAuth(req);
  if (!auth.authorized) return auth.response ?? NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  try {
    const body = await req.json();
    const {
      job_description_id,
      role_title,
      requirements,
      target_skills,
      seniority,
      max_prospects,
    } = body;

    if (!job_description_id) {
      return NextResponse.json(
        { error: 'Missing job_description_id in request body' },
        { status: 400 }
      );
    }

    // Optionally load JD details from database if not supplied
    let resolvedTitle = role_title;
    let resolvedReqs = requirements;

    if (!resolvedTitle || !resolvedReqs) {
      try {
        const { data: jd } = await supabase
          .from('job_descriptions')
          .select('*')
          .eq('id', job_description_id)
          .single();
        if (jd) {
          resolvedTitle = resolvedTitle || jd.title;
          resolvedReqs = resolvedReqs || jd.requirements;
        }
      } catch {
        // Fallback
      }
    }

    if (!resolvedTitle?.trim() || !resolvedReqs?.trim()) {
      return NextResponse.json({ error: 'Job requirements are unavailable.' }, { status: 422 });
    }

    const { prospects, collectionStatus } = await runSourcerAgent({
      job_description_id: Number(job_description_id),
      role_title: resolvedTitle,
      requirements: resolvedReqs,
      target_skills,
      seniority,
      max_prospects: max_prospects || 3,
    });

    return NextResponse.json({
      success: true,
      collectionStatus,
      count: prospects.length,
      prospects: prospects.map((prospect) => ({ ...prospect, intelligence_status: 'validated' })),
    });
  } catch (error: any) {
    console.error('Error executing sourcing run:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to execute autonomous sourcing run' },
      { status: 500 }
    );
  }
}
