import * as webpush from 'web-push';
import type { PushSubscription } from 'web-push';
import { createClient } from '@supabase/supabase-js';

const allowedPushHosts = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && (
      allowedPushHosts.includes(url.hostname) ||
      url.hostname.endsWith('.push.services.mozilla.com') ||
      url.hostname.endsWith('.notify.windows.com')
    );
  } catch {
    return false;
  }
}

export async function sendUserPush(
  userId: string,
  accessToken: string,
  payload: { title: string; body: string; url: string; tag: string },
): Promise<void> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!publicKey || !privateKey || !subject) {
    console.warn('[notifications] Push delivery is disabled until VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT are configured.');
    return;
  }
  if (!supabaseUrl || !anonKey) throw new Error('Supabase is not configured for push delivery.');

  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: rows, error } = await client
    .from('push_subscriptions')
    .select('id,subscription')
    .eq('user_id', userId);
  if (error) throw new Error(`Could not load push subscriptions: ${error.message}`);

  webpush.setVapidDetails(subject, publicKey, privateKey);
  for (const row of rows ?? []) {
    const subscription = row.subscription as PushSubscription;
    if (!subscription?.endpoint || !isAllowedPushEndpoint(subscription.endpoint)) {
      console.error('[notifications] Skipped a push subscription with an unsupported endpoint.');
      continue;
    }
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 120, urgency: 'high' });
    } catch (error) {
      const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number(error.statusCode)
        : 0;
      if (statusCode === 404 || statusCode === 410) {
        const { error: deleteError } = await client.from('push_subscriptions')
          .delete().eq('id', row.id).eq('user_id', userId);
        if (deleteError) console.error('[notifications] Could not remove an expired push subscription.');
      } else {
        console.error(`[notifications] Push provider returned HTTP ${statusCode || 'unknown'}.`);
      }
    }
  }
}
