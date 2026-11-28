import { authenticateRequest } from '@/lib/serverAuth';
import { isAllowedPushEndpoint } from '@/lib/notifications/push';

export const runtime = 'nodejs';

function publicKey() {
  return process.env.VAPID_PUBLIC_KEY || '';
}

export async function GET() {
  const key = publicKey();
  if (!key) return Response.json({ error: 'Push notifications are not configured on this server.' }, { status: 503 });
  return Response.json({ publicKey: key });
}

export async function POST(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to enable notifications.' }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const value: unknown = await req.json();
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error();
    body = value as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid push subscription.' }, { status: 400 });
  }
  const subscription = body.subscription;
  if (typeof subscription !== 'object' || subscription === null || Array.isArray(subscription)) {
    return Response.json({ error: 'Invalid push subscription.' }, { status: 400 });
  }
  const value = subscription as Record<string, unknown>;
  const keys = value.keys;
  if (
    typeof value.endpoint !== 'string' ||
    !isAllowedPushEndpoint(value.endpoint) ||
    typeof keys !== 'object' || keys === null || Array.isArray(keys) ||
    typeof (keys as Record<string, unknown>).p256dh !== 'string' ||
    typeof (keys as Record<string, unknown>).auth !== 'string'
  ) {
    return Response.json({ error: 'The browser returned an unsupported push subscription.' }, { status: 400 });
  }
  const { error } = await auth.client.from('push_subscriptions').upsert({
    user_id: auth.user.id,
    endpoint: value.endpoint,
    subscription: value,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,endpoint' });
  if (error) return Response.json({ error: 'Could not save your notification subscription.' }, { status: 500 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to manage notifications.' }, { status: 401 });
  let endpoint: unknown;
  try {
    const body: unknown = await req.json();
    endpoint = typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>).endpoint
      : undefined;
  } catch {
    return Response.json({ error: 'Invalid push subscription.' }, { status: 400 });
  }
  if (typeof endpoint !== 'string' || !isAllowedPushEndpoint(endpoint)) {
    return Response.json({ error: 'Invalid push endpoint.' }, { status: 400 });
  }
  const { error } = await auth.client.from('push_subscriptions')
    .delete().eq('user_id', auth.user.id).eq('endpoint', endpoint);
  if (error) return Response.json({ error: 'Could not remove your notification subscription.' }, { status: 500 });
  return Response.json({ ok: true });
}
