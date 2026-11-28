import type { Signal } from './types';

export async function checkSafeBrowsingWithStatus(
  urls: string[],
): Promise<{ result: boolean | null; error?: string }> {
  const key = process.env.GOOGLE_SAFE_BROWSING_KEY;
  if (!urls.length) return { result: null };
  if (!key) return { result: null, error: 'GOOGLE_SAFE_BROWSING_KEY is missing' };
  try {
    const response = await fetch('https://safebrowsing.googleapis.com/v4/threatMatches:find?key=' + key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        client: { clientId: 'lwazi', clientVersion: '1.0' },
        threatInfo: {
          threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'],
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: urls.map((url) => ({ url })),
        },
      }),
    });
    if (!response.ok) return { result: null, error: `Google Safe Browsing HTTP ${response.status}` };
    const result = await response.json();
    return { result: !!result.matches?.length };
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error && /timeout|abort/i.test(error.message)
        ? 'Google Safe Browsing request timed out'
        : 'Google Safe Browsing request failed or returned invalid data',
    };
  }
}

export async function checkSafeBrowsing(urls: string[]): Promise<boolean | null> {
  return (await checkSafeBrowsingWithStatus(urls)).result;
}

export function safeBrowsingSignal(result: boolean | null, hasUrls: boolean, error?: string): Signal | null {
  if (result === true) return { id: 'safebrowsing', severity: 'bad', label: 'Google Safe Browsing flags this link as dangerous' };
  if (result === null && hasUrls) {
    return {
      id: 'safebrowsing-unavailable',
      severity: 'warn',
      label: error
        ? `Google Safe Browsing failed (${error}); this link’s safety is unknown`
        : 'Google Safe Browsing could not check this link; its safety is unknown',
    };
  }
  return null;
}
