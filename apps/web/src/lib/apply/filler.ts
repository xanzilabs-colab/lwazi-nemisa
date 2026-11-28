import path from 'node:path';
import type { Page } from 'playwright';
import { gemini } from '../verify/gemini';
import type { DocKey, FieldMap, Flat, UploadMap } from './types';
import { upd } from './jobs';

const mapCache = new Map<string, Record<string, string | null>>();

export async function fillField(page: Page, f: FieldMap, flat: Flat) {
  const v = flat[f.value] ?? f.value;
  if (!v) return;
  const loc = f.selector ? page.locator(f.selector).first() : page.getByLabel(f.label!, { exact: false }).first();
  await loc.scrollIntoViewIfNeeded();
  if (f.type === 'radio') { await page.getByLabel(v, { exact: false }).first().check(); return; }
  if (f.type === 'checkbox') { await loc.check(); return; }
  const tag = await loc.evaluate((e) => e.tagName.toLowerCase());
  if (tag === 'select') await loc.selectOption({ label: v }).catch(() => loc.selectOption(v));
  else await loc.fill(v);
}

export async function fillGeneric(page: Page, flat: Flat, hostName: string): Promise<number> {
  const fields: { i: number; tag: string; type: string; label: string; options?: string[] }[] = await page.evaluate(() => {
    const out: { i: number; tag: string; type: string; label: string; options?: string[] }[] = [];
    document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=submit]):not([type=button]):not([type=password]):not([type=checkbox]),select,textarea')
      .forEach((element: Element, i) => {
        const el = element as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || el.disabled || ("readOnly" in el && el.readOnly)) return;
        el.setAttribute('data-lw', String(i));
        const label = (el.labels && el.labels[0]?.innerText) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || el.id || '';
        out.push({ i, tag: el.tagName.toLowerCase(), type: 'type' in el ? el.type || '' : '', label: String(label).trim().slice(0, 80),
          options: el.tagName === 'SELECT' ? [...(el as HTMLSelectElement).options].map((o) => o.text).slice(0, 40) : undefined });
      });
    return out;
  });
  if (!fields.length) return 0;
  const ck = hostName + JSON.stringify(fields.map((f) => f.label));
  let map = mapCache.get(ck);
  if (!map) {
    const candidate: unknown = await gemini<unknown>(
      `Map each form field to ONE key of the applicant profile, or null if no key fits. Never invent keys.\nProfile keys: ${Object.keys(flat).join(', ')}\nFields: ${JSON.stringify(fields)}`,
      `{"0":"fullName","1":null}`
    );
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) return 0;
    const allowed = new Set(Object.keys(flat));
    map = {};
    for (const field of fields) {
      const key = (candidate as Record<string, unknown>)[String(field.i)];
      if (typeof key === 'string' && allowed.has(key)) map[String(field.i)] = key;
    }
    mapCache.set(ck, map);
  }
  let n = 0;
  for (const f of fields) {
    const key = map[String(f.i)];
    const val = key ? flat[key] : '';
    if (!val) continue;
    const loc = page.locator(`[data-lw="${f.i}"]`).first();
    try {
      await loc.scrollIntoViewIfNeeded();
      if (f.tag === 'select') await loc.selectOption({ label: val }).catch(() => loc.selectOption(val));
      else await loc.fill(val);
      n++;
    } catch { /* skip fields that cannot be filled */ }
  }
  return n;
}

export async function upload(page: Page, u: UploadMap, paths: Partial<Record<DocKey, string>>, id: string): Promise<boolean> {
  const file = paths[u.doc];
  if (!file) { upd(id, { status: 'needs_you', msg: 'Upload needed: ' + u.doc + '. Add it in Personal Information & Documents.' }); return false; }
  try {
    if (u.selector) {
      const input = page.locator(u.selector).first();
      await input.setInputFiles(file);
      await verifyAttachedFile(input, file);
      upd(id, { msg: `Selected ${u.doc} for the application form. The provider's receipt cannot be confirmed until its own upload flow completes.` });
      return true;
    }
    if (u.label) {
      const input = page.getByLabel(u.label, { exact: false }).first();
      await input.setInputFiles(file);
      await verifyAttachedFile(input, file);
      upd(id, { msg: `Selected ${u.doc} for the application form. The provider's receipt cannot be confirmed until its own upload flow completes.` });
      return true;
    }
    if (u.buttonText) {
      const [fc] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 8000 }),
        page.getByText(u.buttonText, { exact: false }).first().click(),
      ]);
      await fc.setFiles(file);
      const names = await (await fc.element()).evaluate((element) => {
        const files = (element as HTMLInputElement).files;
        return files ? Array.from(files, (item) => item.name) : [];
      });
      if (!names.includes(path.basename(file))) throw new Error('The website did not confirm the expected file attachment.');
      upd(id, { msg: `Selected ${u.doc} for the application form. The provider's receipt cannot be confirmed until its own upload flow completes.` });
      return true;
    }
  } catch (e: unknown) { upd(id, { msg: 'Upload failed for ' + u.doc + ': ' + (e instanceof Error ? e.message : 'Unknown error') }); }
  return false;
}

async function verifyAttachedFile(input: import('playwright').Locator, file: string) {
  const names = await input.evaluate((element) => {
    const files = (element as HTMLInputElement).files;
    return files ? Array.from(files, (item) => item.name) : [];
  });
  if (!names.includes(path.basename(file))) throw new Error('The website did not confirm the expected file attachment.');
}

const DOC_WORDS: [DocKey, RegExp][] = [
  ['matric_certificate', /matric.{0,20}certificate|certificate.{0,20}matric/i],
  ['passport', /\bpassport\b/i],
  ['parent2_id', /(?:parent|guardian)\s*(?:2|two|second).{0,35}\b(?:id|identity)\b/i],
  ['parent1_id', /(?:parent|guardian|next of kin).{0,35}\b(?:id|identity)\b/i],
  ['id', /\b(id|identity)\b/i],
  ['transcript', /transcript/i],
  ['school_report', /school report|report card/i],
  ['results', /result|matric|academic/i],
  ['certificate', /\bcertificate\b|\bqualification\b/i],
  ['income', /income|payslip|salary|sassa|affidavit/i],
  ['address', /address|residence|utility/i],
  ['cv', /\bcv\b|resume|curriculum/i],
  ['acceptance', /accept|registration|admission|offer/i],
  ['other', /\bother\b.{0,35}\b(document|attachment)\b|\b(document|attachment)\b.{0,35}\bother\b/i],
];

export async function uploadGeneric(page: Page, paths: Partial<Record<DocKey, string>>, id: string): Promise<{ uploaded: number; missing: DocKey[] }> {
  const inputs = page.locator('input[type=file]');
  const n = await inputs.count();
  let done = 0;
  const missing: DocKey[] = [];
  for (let i = 0; i < n; i++) {
    const el = inputs.nth(i);
    const inputInfo = await el.evaluate((e: HTMLInputElement) => {
      const lab = (e.labels && e.labels[0]?.innerText) || '';
      const near = e.closest('div,li,tr,fieldset,section')?.textContent || '';
      return {
        context: (lab + ' ' + e.name + ' ' + e.id + ' ' + near).slice(0, 300),
        required: e.required || e.getAttribute('aria-required') === 'true',
      };
    });
    const hit = DOC_WORDS.find(([, re]) => re.test(inputInfo.context));
    const file = hit && paths[hit[0]];
    if (!file) {
      if (hit && inputInfo.required) {
        missing.push(hit[0]);
        upd(id, { status: 'needs_you', msg: 'Upload needed: ' + hit[0] + '. Add it in Personal Information & Documents.' });
      }
      continue;
    }
    try {
      await el.setInputFiles(file);
      await verifyAttachedFile(el, file);
      done++;
      upd(id, { msg: `Selected ${hit[0]} for the application form. The provider's receipt cannot be confirmed until its own upload flow completes.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown upload error';
      upd(id, { status: 'needs_you', msg: `Could not confirm upload of ${hit[0]}: ${message}` });
      if (inputInfo.required) missing.push(hit[0]);
    }
  }
  return { uploaded: done, missing: [...new Set(missing)] };
}
