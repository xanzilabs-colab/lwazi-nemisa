import * as cheerio from 'cheerio';
import type { Extracted, Funder } from './types';
import { host } from './checks';
import { normalizeHttpUrl, safeFetchText } from './safe-url';
import { hasSpecificOpportunityEvidence } from './evidence';

export interface RetrievedPage {
  url: string;
  text: string;
  title: string;
  retrievedAt: string;
}

const SOCIAL_HOSTS = new Set(['facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'linkedin.com']);

function textOf(html: string) {
  const $ = cheerio.load(html);
  $('script,style,noscript,nav,footer,svg,iframe').remove();
  return $('body').text().replace(/\s+/g, ' ').trim().slice(0, 15000);
}
export async function retrievePage(url: string, allowedDomains?: string[]): Promise<RetrievedPage> {
  if (!normalizeHttpUrl(url)) throw new Error('Unsafe or unsupported URL');
  const fetched = await safeFetchText(url);
  if (allowedDomains && !allowedDomains.some((domain) => {
    const finalHost = host(fetched.url);
    return finalHost === domain || finalHost.endsWith('.' + domain);
  })) throw new Error('Official source redirected outside its verified domain');
  const text = textOf(fetched.text);
  if (!text) throw new Error('No readable page content was retrieved');
  const pageHost = host(fetched.url);
  const socialHost = [...SOCIAL_HOSTS].some((domain) => pageHost === domain || pageHost.endsWith('.' + domain));
  if (socialHost && /(?:log\s*in|sign\s*in).{0,100}(?:view|see|continue|post|content)|(?:view|see)\s+(?:this\s+)?post.{0,100}(?:log\s*in|sign\s*in)|login required/i.test(text)) {
    throw new Error('This social-media post appears to require login. Paste the post text or upload a screenshot instead.');
  }
  const $ = cheerio.load(fetched.text);
  const title = $('h1').first().text().trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('title').first().text().trim() || '';
  return { url: fetched.url, text, title: title.slice(0, 300), retrievedAt: new Date().toISOString() };
}

export async function pageText(url: string): Promise<string> {
  try { return (await retrievePage(url)).text; }
  catch { return ''; }
}

async function search(q: string): Promise<{ results: { link: string; title: string }[]; available: boolean }> {
  const key = process.env.SERPER_API_KEY;
  if (!key) return { results: [], available: false };
  try {
    const r = await fetch('https://google.serper.dev/search', {
      method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl: 'za', num: 5 }), signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return { results: [], available: false };
    const j = await r.json();
    return {
      results: (j.organic || []).flatMap((o: { link?: unknown; title?: unknown }) =>
        typeof o.link === 'string' && typeof o.title === 'string' ? [{ link: o.link, title: o.title }] : []),
      available: true,
    };
  } catch { return { results: [], available: false }; }
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);

export async function findOfficialPage(funder: Funder, ex: Extracted): Promise<{ page: RetrievedPage | null; searchAvailable: boolean }> {
  const found = await Promise.all(funder.domains.slice(0, 2).map((d) => search(`site:${d} ${ex.title || ex.kind}`)));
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
  return { page: scored[0] ?? null, searchAvailable: found.some((item) => item.available) };
}

export async function discoverOfficial(org: string): Promise<{ url: string | null; searchAvailable: boolean }> {
  const res = await search(`${org} official website bursary learnership`);
  const ok = res.results.find((r) => tokens(org).some((t) => host(r.link).includes(t)));
  return { url: ok ? ok.link : null, searchAvailable: res.available };
}
