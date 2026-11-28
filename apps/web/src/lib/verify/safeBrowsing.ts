import type { Signal } from './types';

export async function checkSafeBrowsing(urls: string[]): Promise<boolean | null> {
  const key = process.env.GOOGLE_SAFE_BROWSING_KEY;
  if (!key || !urls.length) return null;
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
    if (!response.ok) return null;
    const result = await response.json();
    return !!result.matches?.length;
  } catch {
    return null;
  }
}

export function safeBrowsingSignal(result: boolean | null, hasUrls: boolean): Signal | null {
  if (result === true) return { id: 'safebrowsing', severity: 'bad', label: 'Google Safe Browsing flags this link as dangerous' };
  if (result === null && hasUrls) {
    return { id: 'safebrowsing-unavailable', severity: 'warn', label: 'Google Safe Browsing could not check this link; its safety is unknown' };
  }
  return null;
}
