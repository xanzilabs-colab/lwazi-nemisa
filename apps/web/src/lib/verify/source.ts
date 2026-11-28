import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import type { Browser } from 'playwright';
import type { Extracted, Funder } from './types';
import { host } from './checks';
import { createDnsPinnedProxy } from '../apply/outboundProxy';
import { normalizeHttpUrl, safeFetchResource, validateRemoteUrl } from './safe-url';
import { hasSpecificOpportunityEvidence, inferOpportunityTitle } from './evidence';

export interface RetrievedPage {
  url: string;
  text: string;
  title: string;
  retrievedAt: string;
  contentHash: string;
  links: string[];
  applicationLinks: string[];
  applicationTargets?: { url: string; label: string }[];
  redirects?: string[];
}

const OFFICIAL_LINK_PATH = /(?:bursary|scholarship|learnership|internship|apprenticeship|opportunit|application|apply|vacan|career)/i;
const APPLICATION_HOP = /\b(?:apply|applications?|register|registration|portal|submit|create account|sign up|log ?in)\b/i;
const TRACE_LINK_CUE = /\b(?:apply|applications?|register|registration|portal|submit|official|source|provider|website|visit|create account|sign up)\b/i;
const MAX_APPLICATION_HOPS = 8;
const PAGE_CACHE_TTL = 5 * 60_000;
const MAX_CACHED_PAGES = 100;
const pageCache = new Map<string, { expiresAt: number; page: RetrievedPage }>();
const SENSITIVE_URL_PARAMS = /^(?:access_token|auth|authorization|code|id_token|nonce|refresh_token|samlrequest|samlresponse|session|state|token)$/i;
const SOCIAL_HOSTS = new Set(['facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'linkedin.com']);
const GENERIC_PATH_WORDS = new Set([
  'apply', 'application', 'applications', 'bursary', 'bursaries', 'career', 'careers',
  'government', 'internship', 'internships', 'job', 'jobs', 'learnership', 'learnerships',
  'opportunity', 'opportunities', 'programme', 'programmes', 'scholarship', 'scholarships',
  'south', 'africa',
]);
const GENERIC_OPPORTUNITY_TITLE_WORDS = new Set([
  ...GENERIC_PATH_WORDS, 'high', 'school', 'graduate', 'student', 'undergraduate', 'postgraduate',
]);

export function sanitizeTraceUrl(value: string): string {
  const url = normalizeHttpUrl(value);
  if (!url) return value;
  for (const key of [...url.searchParams.keys()]) {
    if (SENSITIVE_URL_PARAMS.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
}

export function isAuthenticationBoundary(url: string): boolean {
  const destination = normalizeHttpUrl(url);
  if (!destination) return true;
  const destinationHost = destination.hostname.toLowerCase();
  return destinationHost === 'login.microsoftonline.com' ||
    destinationHost.endsWith('.login.microsoftonline.com') ||
    destinationHost === 'accounts.google.com' ||
    destinationHost === 'login.live.com' ||
    /\/(?:oauth2\/)?authorize(?:\/|$)/i.test(destination.pathname);
}

export function isRegistrationBoundary(page: RetrievedPage): boolean {
  const pathname = normalizeHttpUrl(page.url)?.pathname ?? '';
  return /\/(?:account\/)?(?:register|registration|signup)(?:\/|$)/i.test(pathname);
}

async function renderPage(url: string, allowedDomains?: string[]): Promise<{ url: string; html: string }> {
  const proxy = await createDnsPinnedProxy();
  let browser: Browser | undefined;
  try {
    const { chromium } = await import('playwright');
    browser = await chromium.launch({
      headless: true,
      proxy: { server: proxy.url, bypass: 'localhost,127.0.0.1,::1' },
      args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    });
    const page = await browser.newPage();
    await page.route('**/*', async (route) => {
      const requestUrl = route.request().url();
      if (/^(data|blob|about):/i.test(requestUrl)) {
        await route.continue();
        return;
      }
      if (!await validateRemoteUrl(requestUrl)) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12000 });
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => undefined);
    const finalUrl = page.url();
    const finalHost = host(finalUrl);
    if (allowedDomains && !allowedDomains.some((domain) => finalHost === domain || finalHost.endsWith(`.${domain}`))) {
      throw new Error('Official source redirected outside its verified domain');
    }
    const html = await page.content();
    if (Buffer.byteLength(html) > 2_000_000) throw new Error('Rendered page is too large');
    return { url: finalUrl, html };
  } finally {
    try {
      await browser?.close();
    } finally {
      await proxy.close();
    }
  }
}

function textOf(html: string) {
  const $ = cheerio.load(html);
  $('script,style,noscript,nav,footer,svg,iframe,header,aside,[aria-hidden="true"],[class*="cookie"],[class*="advert"],[id*="cookie"],[id*="advert"]').remove();
  $('br').replaceWith('\n');
  $('h1,h2,h3,h4,p,li,dt,dd').append('\n');
  return $('body').text().replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim().slice(0, 15000);
}

function traceTargetScore(
  target: { url: string; label: string },
  pageUrl: string,
  pageTitle: string,
  organizationHint = '',
): number {
  const hint = organizationHint || pageTitle.split(/\b(?:bursary|scholarship|learnership|internship|apprenticeship|vacancy|opportunity)\b/i)[0];
  const hintWords = hint.toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !GENERIC_OPPORTUNITY_TITLE_WORDS.has(word));
  const targetHost = host(target.url);
  const targetText = `${target.label} ${targetHost}`.toLowerCase();
  const titleMatches = hintWords.filter((word) => targetText.includes(word)).length;
  const isExternal = targetHost !== host(pageUrl);
  const isAccountAction = /\b(?:create account|register|registration|sign up|log ?in|account)\b/i.test(target.label);
  const isApplyAction = APPLICATION_HOP.test(`${target.label} ${target.url}`);
  return titleMatches * 100 + (isExternal ? 30 : 0) +
    (isAccountAction ? 80 : 0) + (isApplyAction ? 20 : 0);
}

export function pageTitleFromHtml(html: string): string {
  const $ = cheerio.load(html);
  const headings = $('h1,h2,h3').toArray()
    .map((element) => $(element).text().replace(/\s+/g, ' ').trim())
    .filter((title) => title.length >= 12 && title.length <= 300);
  const opportunityHeading = headings.find((title) =>
    /\b(bursary|scholarship|learnership|internship|apprenticeship|vacancy|opportunity)\b/i.test(title) &&
    title.toLowerCase().split(/[^a-z0-9]+/)
      .some((word) => word.length > 3 && !/^\d+$/.test(word) && !GENERIC_OPPORTUNITY_TITLE_WORDS.has(word)));
  return opportunityHeading ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('title').first().text().trim() ||
    headings[0] ||
    '';
}

export function requestedPageMatches(
  requestedUrl: string,
  finalUrl: string,
  title: string,
  text: string,
): boolean {
  let requested: URL;
  try {
    requested = new URL(requestedUrl);
  } catch {
    return false;
  }
  const rawPathPart = requested.pathname.split('/').filter(Boolean).pop() ?? '';
  let lastPathPart = rawPathPart;
  try {
    lastPathPart = decodeURIComponent(rawPathPart);
  } catch {
    lastPathPart = rawPathPart;
  }
  const identityWords = lastPathPart.toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && !/^\d+$/.test(word) && !GENERIC_PATH_WORDS.has(word));
  if (!identityWords.length) return true;

  let final: URL;
  try {
    final = new URL(finalUrl);
  } catch {
    return false;
  }
  if (requested.pathname !== '/' && final.pathname === '/') return false;

  const pageTokens = `${title} ${text.slice(0, 1200)}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const pageWords = new Set(pageTokens);
  for (let index = 0; index < pageTokens.length; index++) {
    for (let count = 2; count <= 3 && index + count <= pageTokens.length; count++) {
      pageWords.add(pageTokens.slice(index, index + count).join(''));
    }
  }
  const matches = identityWords.filter((word) => pageWords.has(word)).length;
  return matches >= Math.min(2, identityWords.length);
}

async function extractPdf(bytes: Buffer): Promise<{ text: string; links: string[] }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
  });
  const document = await task.promise;
  if (document.numPages > 30) {
    await task.destroy();
    throw new Error('The PDF source is too long to check safely.');
  }
  const textParts: string[] = [];
  const links = new Set<string>();
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      let previousY: number | undefined;
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = item.transform[5];
        textParts.push(previousY !== undefined && Math.abs(y - previousY) > 2 ? '\n' : ' ');
        textParts.push(item.str);
        previousY = y;
      }
      const annotations = await page.getAnnotations();
      for (const annotation of annotations) {
        const url = typeof annotation.url === 'string' ? annotation.url : '';
        const normalized = normalizeHttpUrl(url)?.toString();
        if (normalized) links.add(normalized);
      }
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return {
    text: textParts.join('').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim().slice(0, 15000),
    links: [...links].slice(0, 100),
  };
}

function cachePage(cacheKey: string, page: RetrievedPage): void {
  pageCache.set(cacheKey, { page, expiresAt: Date.now() + PAGE_CACHE_TTL });
  if (pageCache.size > MAX_CACHED_PAGES) {
    const oldest = pageCache.keys().next().value;
    if (oldest) pageCache.delete(oldest);
  }
}

export async function retrievePage(
  url: string,
  allowedDomains?: string[],
  options: { requirePageIdentity?: boolean } = {},
): Promise<RetrievedPage> {
  const requirePageIdentity = options.requirePageIdentity !== false;
  const normalizedUrl = normalizeHttpUrl(url);
  if (!normalizedUrl) throw new Error('Unsafe or unsupported URL');
  normalizedUrl.hash = '';
  const cacheKey = `${normalizedUrl.toString()}|${[...(allowedDomains ?? [])].sort().join(',')}`;
  const cached = pageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    pageCache.delete(cacheKey);
    pageCache.set(cacheKey, cached);
    return cached.page;
  }
  if (cached) pageCache.delete(cacheKey);
  const fetched = await safeFetchResource(normalizedUrl.toString());
  if (allowedDomains && !allowedDomains.some((domain) => {
    const finalHost = host(fetched.url);
    return finalHost === domain || finalHost.endsWith('.' + domain);
  })) throw new Error('Official source redirected outside its verified domain');
  const isPdf = fetched.contentType === 'application/pdf' || /\.pdf$/i.test(new URL(fetched.url).pathname);
  if (isPdf) {
    const pdf = await extractPdf(fetched.bytes);
    if (!pdf.text) throw new Error('The PDF has no readable text. Try uploading a clear screenshot of the document.');
    const title = inferOpportunityTitle(pdf.text).slice(0, 300);
    if (requirePageIdentity && !requestedPageMatches(normalizedUrl.toString(), fetched.url, title, pdf.text)) {
      throw new Error('The PDF did not contain the document named in its URL.');
    }
    const result: RetrievedPage = {
      url: fetched.url,
      text: pdf.text,
      title,
      retrievedAt: new Date().toISOString(),
      contentHash: createHash('sha256').update(pdf.text).digest('hex'),
      links: pdf.links,
      applicationLinks: pdf.links.filter((link) =>
        /\bapply|application|bursary|scholarship|learnership|internship\b/i.test(link)).slice(0, 20),
      redirects: fetched.redirects.map(sanitizeTraceUrl),
    };
    cachePage(cacheKey, result);
    return result;
  }
  if (!/(text\/html|text\/plain|application\/xhtml\+xml)/i.test(fetched.contentType)) {
    throw new Error('Unsupported source content type');
  }
  let content = new TextDecoder('utf-8').decode(fetched.bytes);
  let text = textOf(content);
  let finalUrl = fetched.url;
  const redirects = [...fetched.redirects];
  let title = pageTitleFromHtml(content);
  if (text.length < 80 || (requirePageIdentity && !requestedPageMatches(normalizedUrl.toString(), finalUrl, title, text))) {
    const rendered = await renderPage(normalizedUrl.toString(), allowedDomains);
    content = rendered.html;
    finalUrl = rendered.url;
    if (finalUrl !== fetched.url && !redirects.includes(finalUrl)) redirects.push(finalUrl);
    text = textOf(content);
    title = pageTitleFromHtml(content);
  }
  if (!text) throw new Error('No readable page content was retrieved');
  if (requirePageIdentity && !requestedPageMatches(normalizedUrl.toString(), finalUrl, title, text)) {
    throw new Error('The link did not return the specific page named in its URL. Lwazi will not use unrelated homepage content.');
  }
  if (allowedDomains && !allowedDomains.some((domain) => {
    const finalHost = host(finalUrl);
    return finalHost === domain || finalHost.endsWith('.' + domain);
  })) throw new Error('Official source redirected outside its verified domain');
  const pageHost = host(finalUrl);
  const socialHost = [...SOCIAL_HOSTS].some((domain) => pageHost === domain || pageHost.endsWith('.' + domain));
  if (socialHost && /(?:log\s*in|sign\s*in).{0,100}(?:view|see|continue|post|content)|(?:view|see)\s+(?:this\s+)?post.{0,100}(?:log\s*in|sign\s*in)|login required/i.test(text)) {
    throw new Error('This social-media post appears to require login. Paste the post text or upload a screenshot instead.');
  }
  const $ = cheerio.load(content);
  $('script,style,noscript,svg,iframe,nav,header,footer,[role="navigation"],[aria-hidden="true"],[class*="cookie"],[class*="advert"],[id*="cookie"],[id*="advert"]').remove();
  const anchors = $('a[href]').toArray().flatMap((element) => {
    const href = $(element).attr('href');
    if (!href) return [];
    try {
      const link = normalizeHttpUrl(new URL(href, finalUrl).toString());
      return link ? [{
        url: sanitizeTraceUrl(link.toString()),
        label: [
          $(element).text().replace(/\s+/g, ' ').trim(),
          $(element).parent().text().replace(/\s+/g, ' ').trim(),
        ].filter(Boolean).join(' | ').slice(0, 300),
      }] : [];
    } catch {
      return [];
    }
  });
  const links = [...new Set(anchors.map((anchor) => anchor.url))].slice(0, 100);
  const opportunityTypeIndex = /\b(?:bursary|scholarship|learnership|internship|apprenticeship|vacancy|opportunity)\b/i.exec(title)?.index;
  const organizationWords = (opportunityTypeIndex === undefined ? '' : title.slice(0, opportunityTypeIndex))
    .toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !GENERIC_OPPORTUNITY_TITLE_WORDS.has(word));
  const applicationTargets = anchors
    .filter((anchor) => TRACE_LINK_CUE.test(`${anchor.label} ${anchor.url}`) ||
      /\b(?:career|job|vacan|bursary|scholar|learnership|internship)\b/i.test(`${anchor.label} ${anchor.url}`) ||
      (host(anchor.url) !== host(finalUrl) && organizationWords.some((word) =>
        `${anchor.label} ${host(anchor.url)}`.toLowerCase().includes(word))))
    .sort((left, right) =>
      traceTargetScore(right, finalUrl, title) - traceTargetScore(left, finalUrl, title))
    .slice(0, 30)
    .map(({ url, label }) => ({ url, label }));
  const applicationLinks = [...new Set(applicationTargets.map((anchor) => anchor.url))];
  const result: RetrievedPage = {
    url: sanitizeTraceUrl(finalUrl),
    text,
    title: title.slice(0, 300),
    retrievedAt: new Date().toISOString(),
    contentHash: createHash('sha256').update(text).digest('hex'),
    links,
    applicationLinks,
    applicationTargets,
    redirects: redirects.map(sanitizeTraceUrl),
  };
  cachePage(cacheKey, result);
  return result;
}

export function candidateOfficialLinks(pages: RetrievedPage[], funder: Pick<Funder, 'domains'>): string[] {
  return [...new Set(pages.flatMap((page) => page.links))]
    .filter((link) => {
      try {
        const url = new URL(link);
        const linkHost = host(link);
        const officialDomain = funder.domains.some((domain) =>
          linkHost === domain || linkHost.endsWith(`.${domain}`));
        const fromOfficialPage = pages.some((page) => {
          const pageHost = host(page.url);
          return funder.domains.some((domain) =>
            pageHost === domain || pageHost.endsWith(`.${domain}`));
        });
        const pointsToPrimaryDomain = funder.domains.slice(0, 2).some((domain) =>
          linkHost === domain || linkHost.endsWith(`.${domain}`));
        return officialDomain && (
          /\.pdf$/i.test(url.pathname) ||
          OFFICIAL_LINK_PATH.test(decodeURIComponent(url.pathname)) ||
          (fromOfficialPage && pointsToPrimaryDomain)
        );
      } catch {
        return false;
      }
    })
    .slice(0, 5);
}

export async function retrieveLinkedOfficialPages(
  pages: RetrievedPage[],
  funder: Pick<Funder, 'domains'>,
): Promise<{ pages: RetrievedPage[]; failures: number }> {
  const candidates = candidateOfficialLinks(pages, funder);
  const retrieved = await Promise.all(candidates.map(async (url) => {
    try {
      return await retrievePage(url, funder.domains);
    } catch {
      return null;
    }
  }));
  const results = retrieved.filter((page): page is RetrievedPage => Boolean(page));
  return { pages: results, failures: retrieved.length - results.length };
}

function canonicalHttpUrl(value: string): string {
  const url = normalizeHttpUrl(value);
  if (!url) return '';
  url.hash = '';
  return url.toString();
}

function isRelevantTraceTarget(target: { url: string; label: string }): boolean {
  const targetText = `${target.label} ${target.url}`;
  if (/\bcareers?\b/i.test(targetText) && !APPLICATION_HOP.test(targetText)) return false;
  if (TRACE_LINK_CUE.test(targetText)) return true;
  return /\b(?:job|vacan|bursary|scholar|learnership|internship)\b/i.test(targetText);
}

export function nextApplicationUrl(
  page: RetrievedPage,
  visited: ReadonlySet<string>,
  organizationHint = '',
): string | null {
  return rankedApplicationUrls(page, visited, organizationHint)[0] ?? null;
}

function rankedApplicationUrls(
  page: RetrievedPage,
  visited: ReadonlySet<string>,
  organizationHint: string,
): string[] {
  const targets = page.applicationTargets ?? page.applicationLinks.map((url) => ({ url, label: '' }));
  const bestByUrl = new Map<string, { url: string; score: number }>();
  for (const target of targets
    .filter((target) => {
      const canonical = canonicalHttpUrl(target.url);
      return canonical && !visited.has(canonical);
    })
    .filter(isRelevantTraceTarget)) {
    const url = canonicalHttpUrl(target.url);
    const score = traceTargetScore(target, page.url, page.title, organizationHint);
    const existing = bestByUrl.get(url);
    if (!existing || score > existing.score) bestByUrl.set(url, { url: target.url, score });
  }
  return [...bestByUrl.values()]
    .sort((left, right) => right.score - left.score)
    .map((candidate) => candidate.url);
}

export async function crawlApplicationTrail(
  startPage: RetrievedPage,
  maxHops = MAX_APPLICATION_HOPS,
  organizationHint = '',
): Promise<{ pages: RetrievedPage[]; failures: number }> {
  const visited = new Set([canonicalHttpUrl(startPage.url)]);
  const opportunityTypeIndex = /\b(?:bursary|scholarship|learnership|internship|apprenticeship|vacancy|opportunity)\b/i.exec(startPage.title)?.index;
  const trailOrganization = organizationHint ||
    (opportunityTypeIndex === undefined ? '' : startPage.title.slice(0, opportunityTypeIndex).trim());
  const pages: RetrievedPage[] = [];
  const pending = new Map<string, { url: string; score: number }>();
  let failures = 0;
  const enqueueTargets = (page: RetrievedPage) => {
    for (const url of rankedApplicationUrls(page, visited, trailOrganization)) {
      if (isAuthenticationBoundary(url)) continue;
      const canonical = canonicalHttpUrl(url);
      if (!canonical) continue;
      const score = traceTargetScore(
        page.applicationTargets?.find((target) => canonicalHttpUrl(target.url) === canonical) ?? { url, label: '' },
        page.url,
        page.title,
        trailOrganization,
      );
      const existing = pending.get(canonical);
      if (!existing || score > existing.score) pending.set(canonical, { url, score });
    }
  };
  enqueueTargets(startPage);
  while (pending.size && pages.length < Math.min(maxHops, MAX_APPLICATION_HOPS)) {
    const [requestedUrl, candidate] = [...pending.entries()]
      .sort((left, right) => right[1].score - left[1].score)[0];
    pending.delete(requestedUrl);
    if (visited.has(requestedUrl)) continue;
    visited.add(requestedUrl);
    try {
      const nextPage = await retrievePage(candidate.url, undefined, { requirePageIdentity: false });
      const finalUrl = canonicalHttpUrl(nextPage.url);
      if (finalUrl && visited.has(finalUrl) && finalUrl !== requestedUrl) continue;
      visited.add(finalUrl);
      pages.push(nextPage);
      if (isRegistrationBoundary(nextPage)) break;
      enqueueTargets(nextPage);
    } catch {
      failures++;
    }
  }
  return { pages, failures };
}

export async function pageText(url: string): Promise<string> {
  return (await retrievePage(url)).text;
}

interface SearchResult {
  results: { link: string; title: string }[];
  available: boolean;
  error?: string;
}

async function searchWithAvailability(q: string): Promise<SearchResult> {
  const key = process.env.SERPER_API_KEY;
  if (!key) return { results: [], available: false, error: 'SERPER_API_KEY is missing' };
  try {
    const r = await fetch('https://google.serper.dev/search', {
      method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl: 'za', num: 5 }), signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return { results: [], available: false, error: `Serper HTTP ${r.status}` };
    const j = await r.json();
    return {
      results: (j.organic || []).flatMap((o: { link?: unknown; title?: unknown }) =>
        typeof o.link === 'string' && typeof o.title === 'string' ? [{ link: o.link, title: o.title }] : []),
      available: true,
    };
  } catch (error) {
    return {
      results: [],
      available: false,
      error: error instanceof Error && /timeout|abort/i.test(error.message)
        ? 'Serper request timed out'
        : 'Serper request failed or returned invalid data',
    };
  }
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);

export async function searchOfficial(organisation: string, opportunity: string): Promise<{ url: string; title: string }[]> {
  const result = await searchWithAvailability(`${organisation} ${opportunity} official`);
  return result.results.map(({ link, title }) => ({ url: link, title }));
}

export async function findOfficialPageWithStatus(
  funder: Funder,
  ex: Extracted,
): Promise<{ page: RetrievedPage | null; searchAvailable: boolean; searchErrors: string[] }> {
  const found = await Promise.all(funder.domains.slice(0, 2).map((domain) =>
    searchWithAvailability(`site:${domain} ${ex.title || ex.kind} official`)));
  const urls = [...new Set([...found.flatMap((item) => item.results).map((r) => r.link), ...funder.careers])]
    .filter((u) => funder.domains.some((d) => host(u) === d || host(u).endsWith('.' + d)))
    .slice(0, 4);
  const pages = await Promise.all(urls.map(async (url) => {
    try { return await retrievePage(url, funder.domains); }
    catch { return null; }
  }));
  const want = tokens(ex.title + ' ' + ex.kind);
  const scored = pages
    .filter((p): p is RetrievedPage => Boolean(p?.text && hasSpecificOpportunityEvidence(ex, p.text)))
    .map((p) => ({ ...p, s: want.filter((w) => p.text.toLowerCase().includes(w)).length }));
  scored.sort((a, b) => b.s - a.s);
  return {
    page: scored[0] ?? null,
    searchAvailable: found.some((item) => item.available),
    searchErrors: [...new Set(found.flatMap((item) => item.error ? [item.error] : []))],
  };
}

export async function findOfficialPage(funder: Funder, ex: Extracted): Promise<RetrievedPage | null> {
  return (await findOfficialPageWithStatus(funder, ex)).page;
}

export async function discoverOfficialWithStatus(
  org: string,
): Promise<{ url: string | null; searchAvailable: boolean; searchError?: string }> {
  const res = await searchWithAvailability(`${org} official website bursary learnership`);
  const ok = res.results.find((r) => tokens(org).some((t) => host(r.link).includes(t)));
  return { url: ok ? ok.link : null, searchAvailable: res.available, searchError: res.error };
}

export async function discoverOfficial(org: string): Promise<string | null> {
  return (await discoverOfficialWithStatus(org)).url;
}
