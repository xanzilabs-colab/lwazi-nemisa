import { authenticateRequest } from '@/lib/serverAuth';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to view notifications.' }, { status: 401 });
  const { data, error } = await auth.client.from('application_notifications')
    .select('id,application_job_id,kind,title,body,href,created_at,read_at')
    .eq('user_id', auth.user.id)
    .is('read_at', null)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) return Response.json({ error: 'Could not load notifications.' }, { status: 500 });
  return Response.json(data);
}

export async function PATCH(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to manage notifications.' }, { status: 401 });
  let id: unknown;
  try {
    const body: unknown = await req.json();
    id = typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>).id
      : undefined;
  } catch {
    return Response.json({ error: 'Invalid notification request.' }, { status: 400 });
  }
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return Response.json({ error: 'Invalid notification ID.' }, { status: 400 });
  }
  const { error } = await auth.client.from('application_notifications').update({ read_at: new Date().toISOString() })
    .eq('id', id).eq('user_id', auth.user.id);
  if (error) return Response.json({ error: 'Could not mark the notification as read.' }, { status: 500 });
  return Response.json({ ok: true });
}
