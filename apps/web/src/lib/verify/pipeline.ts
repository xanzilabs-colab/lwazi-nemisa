import crypto from 'node:crypto';
import { compareWithStatus, extractWithStatus, unknownComparison } from './compare';
import { buildSignals, expand, host } from './checks';
import { findFunder } from './registry';
import { crawlApplicationTrail, discoverOfficialWithStatus, findOfficialPageWithStatus, retrieveLinkedOfficialPages, retrievePage, type RetrievedPage } from './source';
import { findSubmittedOfficialPage, hasSpecificOpportunityEvidence } from './evidence';
import { decide } from './verdict';
import { normalizeHttpUrl } from './safe-url';
import type { Compare, Funder, VerifyCard, VerifyResult, VerifiedSource } from './types';

export function buildExtractionInput(input: string, pages: RetrievedPage[]): string {
  const pageContext = pages.map((page) =>
    `SOURCE PAGE URL: ${page.url}\nSOURCE PAGE TITLE: ${page.title}\nAPPLICATION LINKS:\n${page.applicationLinks.join('\n')}\nSOURCE PAGE CONTENT:\n${page.text}`,
  ).join('\n\n');
  return [`USER SUBMISSION:\n${input}`, pageContext].filter(Boolean).join('\n\n').slice(0, 12000);
}

const DIRECT_APPLICATION_LABEL = /\b(?:apply(?:\s+(?:now|online|here|for(?:\s+this)?))?|start\s+(?:an?\s+)?application|submit\s+(?:an?\s+)?application|application\s+(?:form|portal)|online\s+application|register|registration|create\s+account|sign\s+up|log\s*in)\b/i;
const DIRECT_APPLICATION_PATH = /\/(?:apply|application(?:-form|-portal)?|portal|account\/(?:register|login)|register|registration|signup|sign-up|login|log-in)(?:\/|$)/i;
const GENERIC_APPLICATION_GUIDANCE_PATH = /\/(?:bursary|bursaries|scholarship|scholarships|learnership|learnerships|internship|internships|opportunity|opportunities)-applications?\/?$/i;

function isDirectApplicationTarget(target: { url: string; label: string }): boolean {
  const label = target.label.split('|')[0].trim();
  const pathname = normalizeHttpUrl(target.url)?.pathname ?? '';
  if (GENERIC_APPLICATION_GUIDANCE_PATH.test(pathname)) return false;
  return DIRECT_APPLICATION_LABEL.test(label) || DIRECT_APPLICATION_PATH.test(pathname);
}

export function selectApplicationDestination(
  page: RetrievedPage,
  applicationPages: RetrievedPage[] = [],
  requestedUrl = '',
): string {
  const targets = [page, ...applicationPages].flatMap((source) =>
    (source.applicationTargets ?? source.applicationLinks.map((url) => ({ url, label: '' })))
      .filter(isDirectApplicationTarget)
      .map((target) => target.url),
  );
  const endpoints = applicationPages
    .map((source) => source.url)
    .filter((url) => DIRECT_APPLICATION_PATH.test(normalizeHttpUrl(url)?.pathname ?? ''));
  const candidates = [...new Set([...targets, ...endpoints]
    .map((url) => normalizeHttpUrl(url)?.toString() ?? '')
    .filter(Boolean))];
  const requested = normalizeHttpUrl(requestedUrl)?.toString() ?? '';
  return candidates.includes(requested) ? requested : candidates[0] ?? '';
}

function toCard(result: Omit<VerifyResult, 'card' | 'ms'>, funder: Funder, applyUrl: string): VerifyCard {
  const comparison = result.compare;
  if (!comparison?.found || !comparison.title || !applyUrl) {
    throw new Error('A verified listing requires an official opportunity and application URL.');
  }
  return {
    id: 'c' + crypto.createHash('sha1').update(applyUrl + comparison.title).digest('hex').slice(0, 8),
    organisation: funder.name,
    title: comparison.title,
    description: comparison.summary || result.extracted.summary,
    type: result.extracted.kind,
    requirements: comparison.requirements,
    closingDate: comparison.closing || result.extracted.closing,
    location: comparison.venue || result.extracted.location || result.extracted.venue,
    officialSource: result.sourceUrl ?? '',
    verificationStatus: 'verified',
    custom: true,
    applyUrl,
    officialApplicationUrl: applyUrl,
    sourceUrl: result.sourceUrl ?? '',
    lastChecked: result.sourceRetrievedAt ?? new Date().toISOString(),
    opportunityType: result.extracted.kind,
  };
}

export function compareDirectOfficialPage(ex: VerifyResult['extracted'], funder: Funder, page: RetrievedPage): Compare {
  if (!hasSpecificOpportunityEvidence(ex, page.text)) return unknownComparison();
  const candidateUrl = selectApplicationDestination(page);
  const applicationHost = candidateUrl ? host(candidateUrl) : '';
  const applicationUrl = candidateUrl && funder.domains.some((domain) =>
    applicationHost === domain || applicationHost.endsWith(`.${domain}`))
    ? candidateUrl
    : '';
  return {
    found: true,
    title: page.title,
    closing: ex.closing && page.text.toLowerCase().includes(ex.closing.toLowerCase()) ? ex.closing : '',
    feeRequired: null,
    venue: '',
    requirements: ex.requirements.filter((requirement) =>
      page.text.toLowerCase().includes(requirement.toLowerCase())),
    summary: page.title,
    applyUrl: applicationUrl,
    mismatches: [],
  };
}

export async function verify(input: string, step: (s: string) => void): Promise<VerifyResult> {
  const t0 = Date.now();
  step('Reading the post');
  const rawUrls = [...new Set(input.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/g) || [])]
    .map((url) => url.replace(/[.,!?;:'"\]]+$/g, ''))
    .filter(Boolean);
  const submittedPages: RetrievedPage[] = [];
  const checksNotCompleted: string[] = [];
  for (const rawUrl of rawUrls.slice(0, 3)) {
    const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    step('Retrieving the submitted link');
    try {
      const page = await retrievePage(normalized);
      submittedPages.push(page);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Retrieval failed';
      checksNotCompleted.push(`Submitted URL ${normalized}: ${message}`);
    }
  }
  if (rawUrls.length > 3) checksNotCompleted.push('Only the first three submitted links were retrieved.');
  if (rawUrls.length > 0 && submittedPages.length === 0)
    checksNotCompleted.push('The submitted page could not be retrieved; paste its text or upload a screenshot instead.');
  const tracePages: RetrievedPage[] = [];
  let applicationTrailFailures = 0;
  for (const sourcePage of submittedPages) {
    const trail = await crawlApplicationTrail(sourcePage, 4);
    applicationTrailFailures += trail.failures;
    for (const tracedPage of trail.pages) {
      if (!tracePages.some((existing) => existing.url === tracedPage.url)) tracePages.push(tracedPage);
    }
    if (tracePages.length >= 8) break;
  }
  const retrievedPages = [...submittedPages, ...tracePages];
  const submittedApplicationLinks = [...new Set(retrievedPages.flatMap((page) => page.applicationLinks))].slice(0, 30);
  const extractionInput = buildExtractionInput(input, retrievedPages);
  const linksToExpand = [...new Set([...rawUrls, ...submittedApplicationLinks])].slice(0, 10);
  const [extraction, urls] = await Promise.all([
    extractWithStatus(extractionInput),
    Promise.all(linksToExpand.map(expand)),
  ]);
  const ex = extraction.extracted;
  if (extraction.usedFallback) {
    if (extraction.failureReason !== 'No source page content was available') {
      checksNotCompleted.push(extraction.failureReason
        ? `Gemini extraction failed (${extraction.failureReason}); only conservative local text extraction was used.`
        : 'Gemini extraction was unavailable or invalid; only conservative local text extraction was used.');
    }
  }
  if (rawUrls.length + submittedApplicationLinks.length > 10) checksNotCompleted.push('Only the first ten links were expanded for safety.');
  const groundedSourceUrls = new Set(
    [...rawUrls, ...submittedPages.flatMap((page) => [page.url, ...page.links])]
      .map((url) => normalizeHttpUrl(url)?.toString() ?? '')
      .filter(Boolean),
  );
  const groundedExtractedUrls = ex.urls.filter((url) => {
    const normalized = normalizeHttpUrl(url)?.toString() ?? '';
    return normalized && groundedSourceUrls.has(normalized);
  });
  const allUrls = [...new Set([
    ...urls,
    ...rawUrls.slice(0, 10),
    ...submittedApplicationLinks,
    ...groundedExtractedUrls,
    ...submittedPages.map((source) => source.url),
  ])].slice(0, 20);
  const hosts = [
    ...retrievedPages.map((source) => host(source.url)),
    ...retrievedPages.flatMap((source) => source.links.map(host)),
    ...groundedExtractedUrls.map(host),
  ].filter(Boolean);

  step('Finding the official source');
  const lookup = await findFunder(ex.org, hosts);
  const funder = lookup.funder;
  if (!lookup.registryAvailable) checksNotCompleted.push('The live official-source registry could not be reached; only the built-in registry was used.');
  const discovery = !funder && ex.org
    ? await discoverOfficialWithStatus(ex.org)
    : { url: null, searchAvailable: true, searchError: undefined };
  const discovered = discovery.url;

  step('Checking links, emails and the website');
  const submittedOfficialPage = funder ? findSubmittedOfficialPage(submittedPages, funder, ex) : null;
  const linkedOfficialResults = funder
    ? await retrieveLinkedOfficialPages(retrievedPages, funder)
    : { pages: [], failures: 0 };
  const linkedOfficialPage = linkedOfficialResults.pages.find((candidate) =>
    hasSpecificOpportunityEvidence(ex, candidate.text)) ?? null;
  if (linkedOfficialResults.failures) {
    checksNotCompleted.push('One or more relevant links on verified organisation pages could not be retrieved; those links could not be checked.');
  }
  const submittedEvidencePage = submittedOfficialPage ?? linkedOfficialPage;
  const submittedPageIsPrimary = Boolean(submittedEvidencePage && funder?.domains.slice(0, 2).some((domain) => {
    const submittedHost = host(submittedEvidencePage.url);
    return submittedHost === domain || submittedHost.endsWith(`.${domain}`);
  }));
  const [signals, officialLookup] = await Promise.all([
    buildSignals(ex, allUrls, funder),
    funder && (!submittedEvidencePage || !submittedPageIsPrimary)
      ? findOfficialPageWithStatus(funder, ex)
      : Promise.resolve(null),
  ]);
  if (signals.some((signal) => signal.id === 'safebrowsing-unavailable')) {
    checksNotCompleted.push('Google Safe Browsing could not check the submitted links; no safe result was assumed.');
  }
  const page = officialLookup?.page ?? submittedEvidencePage;
  const trailStarts = [...new Map(
    [page, submittedEvidencePage]
      .filter((source): source is RetrievedPage => Boolean(source))
      .map((source) => [source.url, source]),
  ).values()];
  const applicationPages = [...tracePages];
  for (const start of trailStarts) {
    if (applicationPages.length >= 8) break;
    if (applicationPages.some((existing) => existing.url === start.url)) continue;
    const trail = await crawlApplicationTrail(start, Math.min(4, 8 - applicationPages.length), ex.org);
    applicationTrailFailures += trail.failures;
    for (const applicationPage of trail.pages) {
      if (!applicationPages.some((existing) => existing.url === applicationPage.url)) {
        applicationPages.push(applicationPage);
      }
    }
  }
  if (applicationTrailFailures) {
    checksNotCompleted.push('One or more relevant source or application links could not be followed safely or did not return a readable page.');
  }
  if (!discovery.searchAvailable || (officialLookup && !officialLookup.searchAvailable)) {
    const searchErrors = [
      discovery.searchError,
      ...(officialLookup?.searchErrors ?? []),
    ].filter((error): error is string => Boolean(error));
    checksNotCompleted.push(searchErrors.length
      ? `Serper search failed (${[...new Set(searchErrors)].join('; ')}); independent official-site discovery was not completed.`
      : 'The configured search provider could not be reached; independent official-site discovery was not completed.');
  }

  if (!funder) checksNotCompleted.push(ex.org
    ? 'No independently verified official domain is registered for this organisation.'
    : 'The organisation could not be identified with enough confidence.');
  if (funder && !page) {
    const reachedVerifiedDomain = tracePages.some((source) => funder.domains.some((domain) => {
      const sourceHost = host(source.url);
      return sourceHost === domain || sourceHost.endsWith(`.${domain}`);
    }));
    checksNotCompleted.push(reachedVerifiedDomain
      ? 'The organisation’s verified website was reached, but it did not confirm this specific opportunity.'
      : 'No specific opportunity page was confirmed on the organisation’s verified domain.');
  }
  if (discovered && !funder) checksNotCompleted.push('A possible official domain was discovered, but it is not independently verified and was not used as evidence.');

  let cmp: Compare | null = null;
  if (page) {
    step('Comparing the post with the official page');
    const comparison = extraction.usedFallback
      ? { comparison: unknownComparison(), completed: false, failureReason: extraction.failureReason }
      : await compareWithStatus(ex, page.text, page.title, page.links);
    cmp = comparison.comparison;
    if (!comparison.completed && funder && page && hasSpecificOpportunityEvidence(ex, page.text)) {
      cmp = compareDirectOfficialPage(ex, funder, page);
    } else if (!comparison.completed && !extraction.usedFallback) {
      checksNotCompleted.push(comparison.failureReason
        ? `Gemini could not compare the post with the official page (${comparison.failureReason}).`
        : 'The official page comparison could not be completed; no verified result was inferred.');
    }
  }

  if (cmp?.found && page) {
    const officialApplicationPages = applicationPages.filter((source) => {
      const sourceHost = host(source.url);
      return funder?.domains.some((domain) =>
        sourceHost === domain || sourceHost.endsWith(`.${domain}`));
    });
    const applyUrl = selectApplicationDestination(page, officialApplicationPages, cmp.applyUrl);
    cmp = { ...cmp, applyUrl };
    if (!applyUrl) {
      checksNotCompleted.push('A direct application destination could not be confirmed on the official source; assisted Apply is unavailable.');
    }
  }

  if (funder && cmp?.applyUrl) {
    const applicationHost = host(cmp.applyUrl);
    const approvedDomain = funder.domains.some((domain) =>
      applicationHost === domain || applicationHost.endsWith(`.${domain}`));
    if (!approvedDomain) {
      signals.push({
        id: 'unapproved-application-domain',
        severity: 'warn',
        label: 'The application link is hosted outside the organisation’s verified domains and has not been independently approved.',
        sourceUrl: page?.url,
      });
      cmp = { ...cmp, applyUrl: '' };
      checksNotCompleted.push('The official page links to an external application provider that is not on an approved-domain list.');
    }
  }

  if (discovered && !funder) signals.push({ id: 'discovered', severity: 'warn', label: 'Possible official site: ' + host(discovered) + ' (not in our verified list)' });
  const { level, reason } = decide(signals, ex, cmp);

  const toSource = (source: RetrievedPage, role: VerifiedSource['role']): VerifiedSource => ({
    url: source.url,
    title: source.title,
    domain: host(source.url),
    retrievedAt: source.retrievedAt,
    contentHash: source.contentHash,
    redirects: source.redirects,
    role,
  });
  const sourcePriority: Record<VerifiedSource['role'], number> = {
    submitted: 0,
    crawled: 1,
    intermediary: 2,
    application: 3,
    official: 4,
  };
  const sourceMap = new Map<string, VerifiedSource>();
  const addSource = (source: RetrievedPage, role: VerifiedSource['role']) => {
    const existing = sourceMap.get(source.url);
    if (!existing || sourcePriority[role] > sourcePriority[existing.role]) {
      sourceMap.set(source.url, toSource(source, role));
    }
  };
  for (const source of submittedPages) addSource(source, 'submitted');
  for (const source of linkedOfficialResults.pages) addSource(source, 'crawled');
  for (const source of tracePages) {
    const sourceHost = host(source.url);
    const isVerifiedDomain = funder?.domains.some((domain) =>
      sourceHost === domain || sourceHost.endsWith(`.${domain}`));
    const isApplicationStep = /\b(?:apply|application|register|registration|portal|signup)\b/i.test(source.url);
    addSource(source, isApplicationStep && isVerifiedDomain
      ? 'application'
      : isVerifiedDomain ? 'official' : 'crawled');
  }
  for (const source of applicationPages) {
    if (!tracePages.some((traced) => traced.url === source.url)) addSource(source, 'application');
  }
  if (page) {
    const pageHost = host(page.url);
    const isPrimary = funder?.domains.slice(0, 2).some((domain) =>
      pageHost === domain || pageHost.endsWith(`.${domain}`));
    addSource(page, isPrimary ? 'official' : 'intermediary');
  }
  const sources = [...sourceMap.values()];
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
  const applyUrl = cmp?.applyUrl;
  const result: VerifyResult = {
    ...base,
    card: level === 'verified' && funder && applyUrl && cmp?.title ? toCard(base, funder, applyUrl) : undefined,
    ms: Date.now() - t0,
  };
  return result;
}
