import { createHash } from 'node:crypto';
import { sendUserPush } from '../notifications/push';

export type JobStatus = 'queued' | 'running' | 'needs_you' | 'ready' | 'error' | 'cancelled';
export interface Job { id: string; status: JobStatus; msg: string; step: string; log: string[]; updated: number; cancel?: boolean; organization?: string; title?: string; }

const g = globalThis as typeof globalThis & {
  __lwJobs?: Map<string, Job>;
  __lwCtx?: Map<string, unknown>;
  __lwJobAuth?: Map<string, { userId: string; accessToken: string; url: string; title?: string; organization?: string; recipeId?: string; backgroundBatch?: boolean }>;
};
g.__lwJobs ??= new Map<string, Job>();
g.__lwCtx ??= new Map<string, unknown>();
g.__lwJobAuth ??= new Map();
export const jobs: Map<string, Job> = g.__lwJobs;
export const contexts: Map<string, unknown> = g.__lwCtx;
export const jobAuth = g.__lwJobAuth;

export function bindJobUser(id: string, auth: { userId: string; accessToken: string; url: string; title?: string; organization?: string; recipeId?: string; backgroundBatch?: boolean }) {
  jobAuth.set(id, auth);
}

async function persistJob(id: string, job: Job) {
  const auth = jobAuth.get(id);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!auth || !supabaseUrl || !supabaseKey) return;
  const response = await fetch(`${supabaseUrl}/rest/v1/application_jobs`, {
    method: "POST",
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify({
      id,
      user_id: auth.userId,
      organization: auth.organization ?? null,
      opportunity_title: auth.title ?? null,
      official_url: auth.url,
      recipe_id: auth.recipeId ?? null,
      status: job.status,
      current_step: job.step,
      message: job.msg,
      log: job.log,
      needs_user: job.status === "needs_you",
      ready_for_review: job.status === "ready",
      cancelled: job.status === "cancelled",
      error: job.status === "error" ? job.msg : null,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) console.error(`[apply] Could not persist job ${id}: HTTP ${response.status}`);
}

async function persistAttentionNotification(id: string, job: Job) {
  const auth = jobAuth.get(id);
  if (auth?.backgroundBatch && job.status === "ready") return;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!auth || !supabaseUrl || !supabaseKey) return;

  const notificationKey = createHash('sha256')
    .update(`${id}:${job.status}:${job.step}:${job.msg}`)
    .digest('hex');
  const needsAction = job.status === 'needs_you' || job.status === 'error';
  const title = needsAction
    ? `${job.status === 'error' ? 'Application stopped' : 'Action needed'}${job.title ? `: ${job.title.slice(0, 100)}` : ''}`
    : `Ready for review${job.title ? `: ${job.title.slice(0, 100)}` : ''}`;
  const body = needsAction
    ? job.msg || job.step || 'Your application needs your attention.'
    : 'Your application is ready for you to review.';
  const response = await fetch(
    `${supabaseUrl}/rest/v1/application_notifications?on_conflict=user_id,notification_key`,
    {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=representation',
      },
      body: JSON.stringify({
        user_id: auth.userId,
        application_job_id: id,
        notification_key: notificationKey,
        kind: needsAction ? 'needs_you' : 'ready',
        title,
        body,
        href: `/prepare/?application=${encodeURIComponent(id)}`,
      }),
    },
  );
  if (!response.ok) {
    console.error(`[apply] Could not persist attention notification for ${id}: HTTP ${response.status}`);
    return;
  }
  const created = await response.json() as unknown;
  if (Array.isArray(created) && created.length > 0) {
    try {
      await sendUserPush(auth.userId, auth.accessToken, {
        title,
        body,
        url: `/prepare/?application=${encodeURIComponent(id)}`,
        tag: `lwazi-application-${id}`,
      });
    } catch (error) {
      console.error('[notifications] Push delivery failed:', error instanceof Error ? error.message : 'Unknown error');
    }
  }
}

export function upd(id: string, p: Partial<Job>) {
  const j: Job = jobs.get(id) ?? { id, status: 'queued', msg: '', step: '', log: [], updated: Date.now() };
  const statusBeforeUpdate = j.status;
  const msgBeforeUpdate = j.msg;
  const stepBeforeUpdate = j.step;
  Object.assign(j, p, { updated: Date.now() });
  if (p.msg) j.log.push(new Date().toLocaleTimeString() + '  ' + p.msg);
  jobs.set(id, j);
  const jobPersistence = persistJob(id, j).catch((error: unknown) => {
    console.error(`[apply] Could not persist job ${id}:`, error instanceof Error ? error.message : 'Unknown error');
  });
  if (
    (j.status === 'needs_you' || j.status === 'ready' || j.status === 'error') &&
    (j.status !== statusBeforeUpdate || j.msg !== msgBeforeUpdate || j.step !== stepBeforeUpdate)
  ) {
    void jobPersistence
      .then(() => persistAttentionNotification(id, j))
      .catch((error: unknown) => {
        console.error('[notifications] Could not persist attention notification:', error instanceof Error ? error.message : 'Unknown error');
      })
      .finally(() => {
        if (j.status === 'ready' || j.status === 'error') jobAuth.delete(id);
      });
  } else if (j.status === 'cancelled') {
    void jobPersistence.finally(() => jobAuth.delete(id));
  }
  return j;
}
export const cancelled = (id: string) => !!jobs.get(id)?.cancel;
