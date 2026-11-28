import path from 'node:path';
import { chromium, type Locator, type Page } from 'playwright';
import { upd, cancelled, contexts } from './jobs';
import { checkpoint } from './blockers';
import { fillField, fillGeneric, upload, uploadGeneric } from './filler';
import { flatten } from './types';
import type { DocKey, Profile, Recipe } from './types';
import { RECIPES } from './recipes';
import { validateRemoteUrl } from '../verify/safe-url';
import { createDnsPinnedProxy } from './outboundProxy';

const NEXT_RE = /^\s*(next|continue|proceed|save\s*(&|and)\s*continue|go to next|start( application)?|begin|get started)\b/i;
const HARD_FINAL = /submit|finish|complete|confirm|send|declare|pay\b/i;
const APPLY_LANDING = /^\s*apply( now)?\s*$/i;

async function btnText(el: Locator) {
  return ((await el.innerText().catch(() => '')) || (await el.getAttribute('value').catch(() => '')) || '').trim();
}
const BUTTONS = 'button:visible, input[type=submit]:visible, input[type=button]:visible, a[role=button]:visible, a.btn:visible';

async function findNext(page: Page, landing: boolean) {
  const c = page.locator(BUTTONS);
  const n = await c.count();
  for (let i = 0; i < n; i++) {
    const el = c.nth(i);
    if (!(await el.isEnabled().catch(() => false))) continue;
    const t = await btnText(el);
    if (!t || HARD_FINAL.test(t)) continue;
    if (NEXT_RE.test(t) || (landing && APPLY_LANDING.test(t))) return { el, t };
  }
  return null;
}
async function findFinal(page: Page) {
  const c = page.locator(BUTTONS);
  const n = await c.count();
  for (let i = 0; i < n; i++) {
    const t = await btnText(c.nth(i));
    if (HARD_FINAL.test(t) || APPLY_LANDING.test(t)) return c.nth(i);
  }
  return null;
}

async function humanScroll(page: Page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight).catch(() => 0);
  for (let y = 0; y < Math.min(h, 1600); y += 380) { await page.mouse.wheel(0, 380); await page.waitForTimeout(90); }
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
}

async function missingRequiredFields(page: Page): Promise<{ label: string; document: boolean }[]> {
  return page.locator('input[required]:not([type=hidden]):not([type=submit]), select[required], textarea[required]').evaluateAll((elements) =>
    elements.flatMap((element) => {
      const field = element as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      const rect = field.getBoundingClientRect();
      if (!rect.width || !rect.height || field.disabled || field.checkValidity()) return [];
      const placeholder = 'placeholder' in field ? field.placeholder : '';
      const label = (field.labels?.[0]?.innerText || field.getAttribute('aria-label') || placeholder || field.name || 'Required field').trim();
      return [{ label: label.slice(0, 100), document: 'type' in field && field.type === 'file' }];
    }));
}

async function launch(userId: string, proxyUrl: string) {
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const dir = path.join(process.cwd(), '.lwazi-browser', safeUserId);
  const headlessTest = process.env.NODE_ENV === 'test' && process.env.LWAZI_APPLY_HEADLESS === 'true';
  const opts = {
    headless: headlessTest,
    viewport: headlessTest ? { width: 1280, height: 900 } : null as never,
    slowMo: headlessTest ? 0 : Number(process.env.APPLY_SLOWMO || 150),
    proxy: { server: proxyUrl, bypass: 'localhost,127.0.0.1,::1' },
    args: headlessTest ? [] : ['--start-maximized', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  };
  try { return await chromium.launchPersistentContext(dir, { ...opts, channel: 'chrome' }); }
  catch { return await chromium.launchPersistentContext(dir, opts); }
}

export async function runApply(id: string, o: {
  url: string;
  recipeId?: string;
  profile: Profile;
  docs: Partial<Record<DocKey, string>>;
  organization?: string;
  title?: string;
  userId: string;
  localDemoOrigin?: string;
}) {
  let proxy: Awaited<ReturnType<typeof createDnsPinnedProxy>> | undefined;
  let ctx: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    upd(id, { status: 'running', msg: 'Starting the secure browser', step: 'Starting browser', organization: o.organization, title: o.title });
    proxy = await createDnsPinnedProxy();
    upd(id, { msg: 'Launching the application browser', step: 'Launching browser' });
    ctx = await launch(o.userId, proxy.url);
    ctx.once('close', () => {
      void proxy?.close().catch((error: unknown) =>
        console.error('[apply] Could not close the private browser proxy:', error instanceof Error ? error.message : 'Unknown error'),
      );
    });
    contexts.set(id, ctx);
    ctx.setDefaultTimeout(process.env.NODE_ENV === 'test' ? 5000 : 12000);
    ctx.setDefaultNavigationTimeout(30000);
    upd(id, { msg: 'Preparing the browser connection', step: 'Preparing browser' });
    await ctx.route('**/*', async (route) => {
      const requestUrl = route.request().url();
      if (/^(data|blob|about):/i.test(requestUrl)) {
        await route.continue();
        return;
      }
      try {
        if (o.localDemoOrigin && new URL(requestUrl).origin === o.localDemoOrigin) {
          await route.continue();
          return;
        }
      } catch {
        await route.abort('blockedbyclient');
        return;
      }
      if (!await validateRemoteUrl(requestUrl)) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });
    let page = await ctx.newPage();
    ctx.on('page', (opened) => {
      if (opened !== page) {
        page = opened;
        upd(id, { msg: 'Following an application tab opened by the website' });
      }
    });
    upd(id, { msg: 'Connecting to the official website', step: 'Opening website' });
    await page.goto(o.url, { waitUntil: 'commit', timeout: 30000 });
    upd(id, { msg: 'Waiting for the application page to become available', step: 'Loading website' });
    await page.locator('body').waitFor({ state: 'visible', timeout: 30000 });
    upd(id, { msg: 'Reading the application page', step: 'Reading page' });

    const flat = flatten(o.profile);
    const hostName = new URL(o.url).hostname;
    const recipe: Recipe | undefined = RECIPES.find((r) => r.id === o.recipeId) ?? RECIPES.find((r) => r.match(o.url));
    let stepNo = 0;
    const missingDocuments = new Set<DocKey>();

    for (let guard = 0; guard < 25; guard++) {
      if (cancelled(id)) throw new Error('Cancelled');
      await checkpoint(page, id);
      await humanScroll(page);

      const step = recipe?.steps[stepNo];
      if (step) {
        upd(id, { msg: step.name, step: step.name });
        for (const f of step.fields ?? []) {
          upd(id, { msg: `Filling ${f.label || f.selector || f.value}` });
          try { await fillField(page, f, flat); }
          catch (error) {
            upd(id, { msg: `Could not fill "${f.label || f.selector}": ${error instanceof Error ? error.message : 'Unknown error'}` });
          }
        }
        for (const u of step.uploads ?? []) {
          if (!await upload(page, u, o.docs, id)) missingDocuments.add(u.doc);
        }
      } else {
        upd(id, { msg: 'Reading the page and filling what I can', step: 'Filling' });
        const n = await fillGeneric(page, flat, hostName).catch(() => 0);
        const uploads = await uploadGeneric(page, o.docs, id).catch(() => ({ uploaded: 0, missing: [] as DocKey[] }));
        uploads.missing.forEach((doc) => missingDocuments.add(doc));
        if (n || uploads.uploaded) upd(id, {
          msg: `Filled ${n} fields and selected ${uploads.uploaded} documents. Provider receipt is not verified.`,
        });
      }
      await checkpoint(page, id);
      if (missingDocuments.size > 0) {
        await page.bringToFront();
        upd(id, {
          status: 'needs_you',
          msg: `Lwazi could not attach required documents: ${[...missingDocuments].join(', ')}. Add the right files in your private vault or finish this step manually in the browser.`,
          step: 'Documents need attention',
        });
        return;
      }

      if (!step?.final) {
        const landing = (await page.locator('input:visible,select:visible,textarea:visible').count()) === 0;
        const nxt = await findNext(page, landing);
        if (nxt) {
          upd(id, { msg: 'Clicking "' + nxt.t + '"' });
          await nxt.el.scrollIntoViewIfNeeded();
          await nxt.el.click();
          stepNo++;
          await page.waitForLoadState('domcontentloaded').catch(() => {});
          await page.waitForTimeout(400);
          continue;
        }
      }

      const fin = await findFinal(page);
      if (fin) {
        await fin.scrollIntoViewIfNeeded().catch(() => {});
        await fin.evaluate((e: HTMLElement) => { e.style.outline = '4px solid #f5b324'; e.style.outlineOffset = '4px'; }).catch(() => {});
      }
      const missingFields = await missingRequiredFields(page);
      if (missingFields.length > 0) {
        await page.bringToFront();
        const missingDocuments = missingFields.filter((field) => field.document);
        const missingDetails = missingFields.filter((field) => !field.document);
        const actions = [
          missingDocuments.length ? `Required documents: ${missingDocuments.map((field) => field.label).join(', ')}` : '',
          missingDetails.length ? `Required details: ${missingDetails.map((field) => field.label).join(', ')}` : '',
        ].filter(Boolean);
        upd(id, {
          status: 'needs_you',
          msg: `Lwazi stopped before final review. ${actions.join('. ')}. Add the missing information or document in Personal Information & Documents, then continue manually in the browser.`,
          step: missingDocuments.length && missingDetails.length ? 'Documents and required fields need attention'
            : missingDocuments.length ? 'Documents need attention' : 'Required fields need attention',
        });
        return;
      }
      await page.bringToFront();
      upd(id, { status: 'ready', msg: 'Ready for your review. Press Submit yourself.', step: 'Ready' });
      return;
    }
    throw new Error('Stopped for safety after too many steps');
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Application assistant failed';
    const wasCancelled = cancelled(id) || message === 'Cancelled';
    upd(id, {
      status: wasCancelled ? 'cancelled' : 'error',
      msg: wasCancelled ? 'Cancelled by user.' : message,
      step: wasCancelled ? 'Cancelled' : 'Could not open website',
    });
    await ctx?.close().catch((closeError: unknown) =>
      console.error('[apply] Could not close the application browser:', closeError instanceof Error ? closeError.message : 'Unknown error'),
    );
    await proxy?.close().catch((closeError: unknown) =>
      console.error('[apply] Could not close the private browser proxy:', closeError instanceof Error ? closeError.message : 'Unknown error'),
    );
    contexts.delete(id);
  }
}
