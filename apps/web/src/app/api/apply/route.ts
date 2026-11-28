import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { authenticateRequest } from '@/lib/serverAuth';
import { jobs, upd, contexts, bindJobUser, jobAuth } from '@/lib/apply/jobs';
import { runApply } from '@/lib/apply/engine';
import type { DocKey, Profile } from '@/lib/apply/types';
import { validateRemoteUrl } from '@/lib/verify/safe-url';

export const runtime = 'nodejs';
export const maxDuration = 60;
const DIR = path.join(process.cwd(), '.vault', 'apply');
const DOC_KEYS = new Set<DocKey>([
  'id', 'passport', 'matric_certificate', 'results', 'transcript', 'school_report', 'income',
  'address', 'cv', 'acceptance', 'certificate', 'parent1_id', 'parent2_id', 'other',
]);
const DOC_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const PROFILE_KEYS = new Set([
  'firstName', 'middleNames', 'surname', 'preferredName', 'fullName', 'idNumber', 'passportNumber',
  'dob', 'gender', 'nationality', 'citizenship', 'email', 'phone', 'altPhone', 'maritalStatus',
  'populationGroup', 'homeLanguage', 'residentialAddress', 'street', 'suburb', 'city', 'province',
  'postalCode', 'country', 'postalAddress', 'kinName', 'kinRelationship', 'kinPhone', 'kinEmail', 'kinAddress',
  'parent1Name', 'parent1IdNumber', 'parent1Phone', 'parent1Email', 'parent1Occupation',
  'parent2Name', 'parent2IdNumber', 'parent2Phone', 'parent2Email', 'educationLevel', 'school',
  'highestQualification', 'qualificationYear', 'matricStatus', 'matricYear', 'average', 'overallAverage',
  'academicAchievements', 'additionalQualifications', 'fieldOfInterest', 'employmentStatus',
  'workExperience', 'skills', 'languages', 'careerInterests', 'preferredStudyFields',
  'preferredInstitutions', 'preferredProvinces', 'studyGoals',
]);

type Auth = NonNullable<Awaited<ReturnType<typeof authenticateRequest>>>;

function profileFrom(value: unknown, marks: unknown): Profile {
  const record = typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const profile: Record<string, unknown> = Object.fromEntries(
    [...PROFILE_KEYS].flatMap((key) =>
      typeof record[key] === 'string' && record[key].trim() ? [[key, record[key]]] : []),
  );
  if (Array.isArray(record.guardians)) {
    profile.guardians = record.guardians.filter((guardian) =>
      typeof guardian === 'object' && guardian !== null && !Array.isArray(guardian),
    );
  }
  if (typeof record.guardianNotApplicable === 'boolean') profile.guardianNotApplicable = record.guardianNotApplicable;
  if (typeof record.postalSame === 'boolean') profile.postalSame = record.postalSame;
  if (typeof marks === 'object' && marks !== null && !Array.isArray(marks)) {
    for (const [subject, mark] of Object.entries(marks as Record<string, unknown>)) {
      if (typeof mark === 'number' && Number.isFinite(mark)) profile[`subject_${subject}`] = String(mark);
    }
  }
  return profile as Profile;
}

async function authenticatedVaultPaths(auth: Auth, jobId: string): Promise<{ paths: Partial<Record<DocKey, string>>; directory: string }> {
  const directory = path.join(DIR, jobId);
  await fs.mkdir(directory, { recursive: true });
  const { data: files, error: listError } = await auth.client.from('application_documents')
    .select('document_key,storage_path,file_size')
    .eq('user_id', auth.user.id);
  if (listError) throw new Error('Could not access your private document vault.');

  const paths: Partial<Record<DocKey, string>> = {};
  for (const file of files ?? []) {
    const key = file.document_key as DocKey;
    if (!DOC_KEYS.has(key) || typeof file.storage_path !== 'string') continue;
    const ext = path.extname(file.storage_path).toLowerCase();
    if (!DOC_EXTENSIONS.has(ext)) continue;
    const { data: blob, error } = await auth.client.storage.from('lwazi-vault').download(file.storage_path);
    if (error || !blob) throw new Error(`Could not retrieve the saved ${key} document.`);
    if (blob.size > 10 * 1024 * 1024) throw new Error(`The saved ${key} document is too large to upload safely.`);
    const target = path.join(directory, `${key}${ext}`);
    await fs.writeFile(target, Buffer.from(await blob.arrayBuffer()), { mode: 0o600 });
    paths[key] = target;
  }
  return { paths, directory };
}

async function getOwnedJob(auth: Auth, id: string) {
  const { data, error } = await auth.client.from('application_jobs')
    .select('id,user_id,status,current_step,message,log,needs_user,ready_for_review,cancelled,organization,opportunity_title,updated_at')
    .eq('id', id).eq('user_id', auth.user.id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function POST(req: Request) {
  if (process.env.VERCEL || process.env.APPLY_ENABLED !== 'true')
    return Response.json({ error: 'Assisted apply runs only on the configured local browser machine.' }, { status: 501 });
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to start an application session.' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    const value: unknown = await req.json();
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return Response.json({ error: 'Invalid application request.' }, { status: 400 });
    }
    body = value as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid application request.' }, { status: 400 });
  }

  if (typeof body.url !== 'string' || body.url.length > 2048)
    return Response.json({ error: 'A valid application URL is required.' }, { status: 400 });
  const recipeId = typeof body.recipeId === 'string' ? body.recipeId : undefined;
  let url: URL;
  try { url = new URL(body.url); }
  catch { return Response.json({ error: 'The application URL is invalid.' }, { status: 400 }); }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password)
    return Response.json({ error: 'Only public HTTP or HTTPS application pages are supported.' }, { status: 400 });

  const localDemoOrigin = new URL(req.url).origin;
  const isLocalDemo = recipeId === 'mock' &&
    url.origin === localDemoOrigin && url.pathname === '/mock-funder';
  if (!isLocalDemo && !await validateRemoteUrl(url.toString()))
    return Response.json({ error: 'The application website is not a safe, publicly reachable destination.' }, { status: 400 });

  const { data: profileRow, error: profileError } = await auth.client.from('profiles')
    .select('application_profile,marks').eq('user_id', auth.user.id).maybeSingle();
  if (profileError) return Response.json({ error: 'Could not load your saved application profile.' }, { status: 500 });

  const id = crypto.randomUUID();
  let vault: { paths: Partial<Record<DocKey, string>>; directory: string };
  try {
    vault = await authenticatedVaultPaths(auth, id);
  } catch (error) {
    await fs.rm(path.join(DIR, id), { recursive: true, force: true });
    return Response.json({ error: error instanceof Error ? error.message : 'Could not read the private document vault.' }, { status: 502 });
  }

  const organization = typeof body.organization === 'string' ? body.organization.slice(0, 160) : undefined;
  const title = typeof body.title === 'string' ? body.title.slice(0, 200) : undefined;
  bindJobUser(id, {
    userId: auth.user.id,
    accessToken: auth.token,
    url: url.toString(),
    organization,
    title,
    recipeId,
  });
  upd(id, { status: 'queued', msg: 'Starting', organization, title });
  const profile = profileFrom(profileRow?.application_profile, profileRow?.marks);

  void runApply(id, {
    url: url.toString(),
    recipeId,
    profile,
    docs: vault.paths,
    organization,
    title,
    userId: auth.user.id,
    localDemoOrigin: isLocalDemo ? localDemoOrigin : undefined,
  }).finally(() => fs.rm(vault.directory, { recursive: true, force: true }));

  return Response.json({ id });
}

export async function GET(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to access application sessions.' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!id) {
    try {
      const { data, error } = await auth.client.from('application_jobs')
        .select('id,status,current_step,message,log,updated_at,organization,opportunity_title')
        .eq('user_id', auth.user.id)
        .in('status', ['queued', 'running', 'needs_you', 'ready'])
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return Response.json(null);
      return Response.json({
        id: data.id,
        status: data.status,
        step: data.current_step,
        msg: data.message,
        log: Array.isArray(data.log) ? data.log : [],
        updated: new Date(data.updated_at).getTime(),
        organization: data.organization ?? undefined,
        title: data.opportunity_title ?? undefined,
      });
    } catch {
      return Response.json({ error: 'Could not restore the application session.' }, { status: 500 });
    }
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid application session.' }, { status: 400 });
  try {
    const owner = jobAuth.get(id);
    if (owner?.userId === auth.user.id) {
      const local = jobs.get(id);
      if (local) return Response.json(local);
    }
    const row = await getOwnedJob(auth, id);
    if (!row) return Response.json({ error: 'Application session not found.' }, { status: 404 });
    return Response.json({
      id: row.id,
      status: row.status,
      step: row.current_step,
      msg: row.message,
      log: Array.isArray(row.log) ? row.log : [],
      updated: new Date(row.updated_at).getTime(),
      organization: row.organization ?? undefined,
      title: row.opportunity_title ?? undefined,
    });
  } catch {
    return Response.json({ error: 'Could not load the application session.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: 'Sign in to manage application sessions.' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid application session.' }, { status: 400 });
  try {
    const owner = jobAuth.get(id);
    if (owner?.userId !== auth.user.id) {
      const row = await getOwnedJob(auth, id);
      if (!row) return Response.json({ error: 'Application session not found.' }, { status: 404 });
    }
    const job = jobs.get(id);
    if (job) {
      job.cancel = true;
      upd(id, { status: 'cancelled', msg: 'Cancelled by user.' });
    }
    const { error: updateError } = await auth.client.from('application_jobs').update({
      status: 'cancelled',
      current_step: 'Cancelled',
      message: 'Cancelled by user.',
      needs_user: false,
      cancelled: true,
      updated_at: new Date().toISOString(),
    }).eq('id', id).eq('user_id', auth.user.id);
    if (updateError) return Response.json({ error: 'Could not save the cancellation state.' }, { status: 500 });
    const context = contexts.get(id) as { close?: () => Promise<void> } | undefined;
    await context?.close?.();
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Could not cancel the application session.' }, { status: 500 });
  }
}
