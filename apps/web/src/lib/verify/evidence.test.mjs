import assert from 'node:assert/strict';
import test from 'node:test';
import { findSubmittedOfficialPage, hasSpecificOpportunityEvidence, inferOpportunityTitle } from './evidence.ts';
import { FUNDERS } from './registry.ts';
import { normalizeHttpUrl, validateRemoteUrl } from './safe-url.ts';
import { decide, toSavedVerdict } from './verdict.ts';
import { checkSafeBrowsing, safeBrowsingSignal } from './safeBrowsing.ts';

const extracted = (title, overrides = {}) => ({
  org: 'Sasol',
  title,
  urls: [],
  emails: [],
  phones: [],
  feeMentioned: false,
  feeAmount: '',
  closing: '',
  venue: '',
  kind: 'Job',
  requirements: [],
  summary: '',
  ...overrides,
});

test('a generic careers page cannot confirm a specific opportunity', () => {
  const page = 'Sasol Careers. Explore career opportunities and apply now. Our careers page.';
  assert.equal(hasSpecificOpportunityEvidence(extracted('Sasol Careers'), page), false);
  assert.equal(hasSpecificOpportunityEvidence(extracted('Junior Financial Analyst'), page), false);
});

test('specific title and official opportunity details are required', () => {
  const page = 'Junior Financial Analyst. Position details and eligibility requirements. Closing date: 30 June.';
  assert.equal(hasSpecificOpportunityEvidence(extracted('Junior Financial Analyst'), page), true);
  assert.equal(hasSpecificOpportunityEvidence(extracted('Junior Financial Analyst'), 'Junior Financial Analyst roles at Sasol.'), false);
});

test('a submitted official opportunity page is used, but an imitation domain is not', () => {
  const opportunity = extracted('Junior Financial Analyst');
  const officialPage = {
    url: 'https://careers.sasol.com/jobs/123',
    title: 'Junior Financial Analyst',
    text: 'Junior Financial Analyst. Position details and eligibility requirements. Closing date: 30 June.',
    retrievedAt: '2026-11-28T00:00:00.000Z',
  };
  const funder = { name: 'Sasol', aliases: ['sasol'], domains: ['sasol.com'], emailDomains: ['sasol.com'], careers: [] };
  assert.equal(findSubmittedOfficialPage([officialPage], funder, opportunity), officialPage);
  assert.equal(
    findSubmittedOfficialPage([{ ...officialPage, url: 'https://sasol-careers.example/jobs/123' }], funder, opportunity),
    null,
  );
  assert.equal(
    findSubmittedOfficialPage([{ ...officialPage, text: 'Sasol Careers. Browse current opportunities.' }], funder, opportunity),
    null,
  );
});

test('StudyTrust can confirm a Standard Bank listing with specific opportunity details', () => {
  const funder = FUNDERS.find((item) => item.id === 'standard-bank');
  assert.ok(funder);
  const opportunity = extracted('Standard Bank Group Bursary', { org: 'Standard Bank Group', kind: 'Bursary' });
  const page = {
    url: 'https://studytrust.org.za/standardbank/',
    title: 'Standard Bank Group Bursary',
    text: 'The Standard Bank Group Bursary Programme supports undergraduate and postgraduate studies. Minimum selection criteria apply. Applications close on 30 September.',
  };
  assert.equal(findSubmittedOfficialPage([page], funder, opportunity), page);
});

test('local title extraction skips OCR wrappers and sample disclaimers', () => {
  assert.equal(
    inferOpportunityTitle('OCR POSTER TEXT:\nSAMPLE ONLY - NOT A REAL OPPORTUNITY\nTest Senior Data Analyst\nClosing date: 30 June 2026'),
    'Test Senior Data Analyst',
  );
  assert.equal(inferOpportunityTitle('https://www.sasol.com/careers\nSOURCE PAGE TITLE: Sasol Careers'), 'Sasol Careers');
});

test('a single warning is not classified or saved as suspicious', () => {
  const claims = extracted('Community bursary', { emails: ['apply@gmail.com'] });
  const signals = [{ id: 'freemail', severity: 'warn', label: 'Confirm the free email on the official site.' }];
  const result = decide(signals, claims, null);
  assert.equal(result.level, 'unverified');
  assert.equal(toSavedVerdict(result.level), 'needs_verification');
  assert.equal(toSavedVerdict('fake'), 'confirmed_scam');
});

test('an unavailable Safe Browsing check is reported as unknown, not clean', async () => {
  const key = process.env.GOOGLE_SAFE_BROWSING_KEY;
  delete process.env.GOOGLE_SAFE_BROWSING_KEY;
  try {
    assert.equal(await checkSafeBrowsing(['https://sasol.com/apply']), null);
    assert.equal(safeBrowsingSignal(null, true)?.id, 'safebrowsing-unavailable');
    assert.equal(safeBrowsingSignal(null, true)?.severity, 'warn');
    assert.equal(safeBrowsingSignal(false, true), null);
  } finally {
    if (key === undefined) delete process.env.GOOGLE_SAFE_BROWSING_KEY;
    else process.env.GOOGLE_SAFE_BROWSING_KEY = key;
  }
});

test('unknown official fee policy is not proof of fraud', () => {
  const result = decide(
    [{ id: 'fee', severity: 'warn', label: 'The post asks for money.' }],
    extracted('Junior Financial Analyst', { feeMentioned: true, feeAmount: 'R500' }),
    {
      found: true,
      title: 'Junior Financial Analyst',
      closing: '',
      feeRequired: null,
      venue: '',
      requirements: [],
      summary: '',
      applyUrl: '',
      mismatches: [],
    },
  );
  assert.notEqual(result.level, 'fake');
});

test('a result without official-source evidence stays unverified based on evidence alone', () => {
  const result = decide([], extracted('Standard Bank bursary'), null);
  assert.equal(result.level, 'unverified');
});

test('remote retrieval rejects loopback, private destinations and unsupported ports', async () => {
  assert.equal(normalizeHttpUrl('file:///C:/Windows/win.ini'), null);
  assert.equal(normalizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(normalizeHttpUrl('data:text/plain,hello'), null);
  assert.equal(await validateRemoteUrl('http://127.0.0.1'), null);
  assert.equal(await validateRemoteUrl('http://[::1]'), null);
  assert.equal(await validateRemoteUrl('http://192.168.1.1'), null);
  assert.equal(await validateRemoteUrl('http://100.64.0.1'), null);
  assert.equal(await validateRemoteUrl('http://[fe80::1]'), null);
  assert.equal(await validateRemoteUrl('http://[ff02::1]'), null);
  assert.equal(await validateRemoteUrl('http://[2001:db8::1]'), null);
  assert.equal(await validateRemoteUrl('http://[3fff::1]'), null);
  assert.equal(await validateRemoteUrl('https://example.com:8080'), null);
  assert.equal(await validateRemoteUrl('file:///C:/Windows/win.ini'), null);
});
