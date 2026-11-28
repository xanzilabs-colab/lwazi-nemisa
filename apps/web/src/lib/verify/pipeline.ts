import crypto from 'node:crypto';
import { extract, compare } from './compare';
import { buildSignals, expand, host } from './checks';
import { findFunder } from './registry';
import { findOfficialPage, discoverOfficial, retrievePage, type RetrievedPage } from './source';
import { findSubmittedOfficialPage } from './evidence';
import { scorePost } from './localModel';
import { decide } from './verdict';
import type { Compare, Funder, VerifyCard, VerifyResult } from './types';

const MO = 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec'.split(',');

function daysUntil(s: string): number {
  const t = Date.parse(s);
  return Number.isNaN(t) ? 30 : Math.max(0, Math.ceil((t - Date.now()) / 864e5));
}

function toCard(r: Omit<VerifyResult, 'card' | 'ms'>, funder: Funder, applyUrl: string): VerifyCard {
  const c = r.compare as Compare, ex = r.extracted;
  const days = daysUntil(c.closing || ex.closing);
  const d = new Date(); d.setDate(d.getDate() + days);
  const type = ex.kind === 'Other' ? 'Job' : ex.kind;
  const card = [funder.name, host(applyUrl) || funder.domains[0], c.title, c.summary || ex.summary,
    `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`, days, type, 'university,student,african', 'You (checked by Lwazi)'] as unknown as VerifyCard;
  Object.assign(card, {
    id: 'c' + crypto.createHash('sha1').update(applyUrl + c.title).digest('hex').slice(0, 8),
    custom: true,
    applyUrl,
    officialApplicationUrl: applyUrl,
    sourceUrl: r.sourceUrl ?? '',
    verificationStatus: 'verified',
    lastChecked: r.sourceRetrievedAt ?? new Date().toISOString(),
    requirements: c.requirements,
    description: c.summary || ex.summary,
    location: c.venue || ex.venue,
    opportunityType: ex.kind,
    closingDate: c.closing || ex.closing,
  });
  return card;
}

export async function verify(input: string, step: (s: string) => void): Promise<VerifyResult> {
  const t0 = Date.now();
  step('Reading the post');
  const rawUrls = (input.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/g) || [])
    .map((url) => url.replace(/[.,!?;:'"\]]+$/g, ''))
    .filter(Boolean);
  const submittedSources: { url: string; role: 'submitted'; retrievedAt: string }[] = [];
  const submittedPages: RetrievedPage[] = [];
  const checksNotCompleted: string[] = [];
  for (const rawUrl of rawUrls.slice(0, 3)) {
    const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    step('Retrieving the submitted link');
    try {
      const page = await retrievePage(normalized);
      submittedSources.push({ url: page.url, role: 'submitted', retrievedAt: page.retrievedAt });
      submittedPages.push(page);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Retrieval failed';
      checksNotCompleted.push(`Submitted URL ${normalized}: ${message}`);
    }
  }
  if (rawUrls.length > 3) checksNotCompleted.push('Only the first three submitted links were retrieved.');
  if (rawUrls.length > 0 && submittedSources.length === 0)
    checksNotCompleted.push('The submitted page could not be retrieved; paste its text or upload a screenshot instead.');
  const [ex, modelScore, urls] = await Promise.all([extract(input), scorePost(input), Promise.all(rawUrls.map(expand))]);
  const allUrls = [...new Set([...urls, ...ex.urls.map((u) => u), ...submittedSources.map((source) => source.url)])];
  const hosts = allUrls.map(host).filter(Boolean);

  step('Finding the official source');
  const lookup = await findFunder(ex.org, hosts);
  const funder = lookup.funder;
  if (!lookup.registryAvailable) checksNotCompleted.push('The live official-source registry could not be reached; only the built-in registry was used.');
  const discovery = !funder && ex.org
    ? await discoverOfficial(ex.org)
    : { url: null, searchAvailable: true };
  const discovered = discovery.url;

  step('Checking links, emails and the website');
  const submittedOfficialPage = funder ? findSubmittedOfficialPage(submittedPages, funder, ex) : null;
  const [signals, officialLookup] = await Promise.all([
    buildSignals(ex, allUrls, funder),
    funder && !submittedOfficialPage
      ? findOfficialPage(funder, ex)
      : Promise.resolve(submittedOfficialPage ? { page: submittedOfficialPage, searchAvailable: true } : null),
  ]);
  if (signals.some((signal) => signal.id === 'safebrowsing-unavailable')) {
    checksNotCompleted.push('Google Safe Browsing could not check the submitted links; no safe result was assumed.');
  }
  const page = officialLookup?.page ?? null;
  if (!discovery.searchAvailable || (officialLookup && !officialLookup.searchAvailable))
    checksNotCompleted.push('The configured search provider could not be reached; independent official-site discovery was not completed.');

  if (!funder) checksNotCompleted.push(ex.org
    ? 'No independently verified official domain is registered for this organisation.'
    : 'The organisation could not be identified with enough confidence.');
  if (funder && !page) checksNotCompleted.push('No specific opportunity page was confirmed on the organisation’s verified domain.');
  if (discovered && !funder) checksNotCompleted.push('A possible official domain was discovered, but it is not independently verified and was not used as evidence.');

  let cmp: Compare | null = null;
  if (page) {
    step('Comparing the post with the official page');
    cmp = await compare(ex, page.text, page.title);
  }

  const { level, reason } = decide(signals, ex, cmp, modelScore);
  if (discovered && !funder) signals.push({ id: 'discovered', severity: 'warn', label: 'Possible official site: ' + host(discovered) + ' (not in our verified list)' });

  const sources = [
    ...submittedSources.filter((source) => source.url !== page?.url),
    ...(page ? [{ url: page.url, role: 'official' as const, retrievedAt: page.retrievedAt }] : []),
  ];
  const base = {
    level,
    reason,
    signals,
    extracted: ex,
    sourceUrl: page?.url,
    sourceRetrievedAt: page?.retrievedAt,
    sources,
    checksNotCompleted,
    compare: cmp ?? undefined,
  };
  const applyUrl = page?.url;
  const result: VerifyResult = {
    ...base,
    card: level === 'verified' && funder && applyUrl && cmp?.title ? toCard(base, funder, applyUrl) : undefined,
    ms: Date.now() - t0,
  };
  return result;
}
