import type { Extracted, Funder } from './types';

const GENERIC_TITLE_WORDS = new Set([
  'apply', 'application', 'applications', 'career', 'careers', 'employment', 'graduate',
  'internship', 'job', 'jobs', 'learnership', 'opportunity', 'opportunities', 'programme',
  'program', 'recruitment', 'scholarship', 'vacancy', 'vacancies', 'work', 'bursary',
]);

export function inferOpportunityTitle(text: string): string {
  const sourceTitle = /^\s*SOURCE PAGE TITLE:\s*(.+)$/im.exec(text)?.[1]?.trim();
  if (sourceTitle) return sourceTitle.slice(0, 120);

  const lines = text
    .replace(/^\s*(?:OCR POSTER TEXT|POSTER TEXT):\s*/im, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 5 && line.length <= 120);
  const isCandidate = (line: string) => {
    if (/^(https?:\/\/|www\.|sample only|not a real|forwarded|requirements?\b|eligibility\b|closing date\b|deadline\b|location\b|venue\b|contact\b|email\b|phone\b|apply now\b|application closes\b)/i.test(line)) return false;
    if (/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(line) || /^https?:\/\//i.test(line)) return false;
    return (line.match(/[a-z0-9]+/gi) ?? []).length >= 2 && !/^[^:]{2,24}:\s/.test(line);
  };
  const candidates = lines.filter(isCandidate);
  const specific = candidates.find((line) => /\b(bursary|learnership|internship|vacancy|analyst|engineer|trainee|scholarship|apprentice|position)\b/i.test(line));
  return (specific ?? candidates[0] ?? lines[0] ?? '').slice(0, 120);
}

export function hasSpecificOpportunityEvidence(ex: Extracted, official: string): boolean {
  const orgWords = new Set((ex.org.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => word.length > 2));
  const titleWords = (ex.title.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((word) => word.length > 3 && !/^\d+$/.test(word) && !GENERIC_TITLE_WORDS.has(word) && !orgWords.has(word));

  if (titleWords.length < 2) return false;

  const pageWords = new Set(official.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const matched = titleWords.filter((word) => pageWords.has(word)).length;
  const enoughTitleEvidence = matched === titleWords.length;
  const hasOpportunityDetails = /\b(closing date|deadline|eligibility|requirements|job reference|vacancy reference|position details|apply online|application closes)\b/i.test(official);
  return enoughTitleEvidence && hasOpportunityDetails;
}

export function findSubmittedOfficialPage<T extends { url: string; text: string }>(
  pages: T[],
  funder: Pick<Funder, 'domains'>,
  ex: Extracted,
): T | null {
  return pages.find((page) => {
    let pageHost = '';
    try {
      pageHost = new URL(page.url).hostname.replace(/^www\./, '').replace(/\.$/, '').toLowerCase();
    } catch {
      return false;
    }
    return funder.domains.some((domain) =>
      (pageHost === domain || pageHost.endsWith(`.${domain}`)) &&
      hasSpecificOpportunityEvidence(ex, page.text),
    );
  }) ?? null;
}
