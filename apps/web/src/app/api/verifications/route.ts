import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

async function authenticated(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !key) return null;
  const client = createClient(url, key);
  const { data, error } = await client.auth.getUser(token);
  return error ? null : { client, user: data.user };
}

export async function POST(req: Request) {
  const auth = await authenticated(req);
  if (!auth) return Response.json({ error: 'Sign in to save verification history.' }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: 'Invalid verification record.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid verification record.' }, { status: 400 });
  }
  const submittedText = typeof body.submittedText === 'string' ? body.submittedText.slice(0, 8000) : '';
  if (!submittedText) return Response.json({ error: 'Missing submitted text.' }, { status: 400 });
  const allowedVerdicts = new Set(['verified', 'caution', 'fake', 'unverified']);
  const verdict = typeof body.verdict === 'string' && allowedVerdicts.has(body.verdict) ? body.verdict : 'unverified';
  const submissionType = ['text', 'url', 'image'].includes(String(body.submissionType)) ? String(body.submissionType) : 'text';
  const generatedListing = typeof body.generatedListing === 'object' && body.generatedListing !== null
    ? body.generatedListing as Record<string, unknown>
    : null;
  const { error } = await auth.client.from('verification_history').insert({
    user_id: auth.user.id,
    submitted_text: submittedText,
    submission_type: submissionType,
    verdict,
    reason: typeof body.reason === 'string' ? body.reason.slice(0, 2000) : '',
    source_url: body.sourceUrl ? String(body.sourceUrl) : null,
    extracted: body.extracted ?? {},
    comparison: body.comparison ?? null,
    evidence: Array.isArray(body.evidence) ? body.evidence : [],
    source_urls: Array.isArray(body.sources) ? body.sources : [],
    checks_not_completed: Array.isArray(body.checksNotCompleted) ? body.checksNotCompleted : [],
    generated_opportunity_id: typeof generatedListing?.id === 'string' ? generatedListing.id : null,
    generated_listing: generatedListing,
  });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}

export async function GET(req: Request) {
  const auth = await authenticated(req);
  if (!auth) return Response.json({ error: 'Sign in to view verification history.' }, { status: 401 });
  const { data, error } = await auth.client
    .from('verification_history')
    .select('*')
    .eq('user_id', auth.user.id)
    .order('checked_at', { ascending: false })
    .limit(100);
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data ?? []);
}
