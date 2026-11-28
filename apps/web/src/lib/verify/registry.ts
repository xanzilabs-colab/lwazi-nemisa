import type { Funder } from './types';

export const FUNDERS: Funder[] = [
  { id: 'nsfas', name: 'NSFAS', aliases: ['nsfas', 'national student financial aid scheme'], domains: ['nsfas.org.za'], emailDomains: ['nsfas.org.za'], careers: ['https://www.nsfas.org.za'] },
  { id: 'eskom', name: 'Eskom', aliases: ['eskom'], domains: ['eskom.co.za'], emailDomains: ['eskom.co.za'], careers: ['https://www.eskom.co.za/careers/'] },
  { id: 'sasol', name: 'Sasol', aliases: ['sasol'], domains: ['sasol.com'], emailDomains: ['sasol.com'], careers: ['https://www.sasol.com/careers'] },
  { id: 'transnet', name: 'Transnet', aliases: ['transnet'], domains: ['transnet.net'], emailDomains: ['transnet.net'], careers: ['https://www.transnet.net/Careers/'] },
  { id: 'anglo-american', name: 'Anglo American', aliases: ['anglo american', 'anglo'], domains: ['angloamerican.com'], emailDomains: ['angloamerican.com'], careers: ['https://www.angloamerican.com/careers'] },
  { id: 'nedbank', name: 'Nedbank', aliases: ['nedbank'], domains: ['nedbank.co.za'], emailDomains: ['nedbank.co.za'], careers: ['https://www.nedbank.co.za/content/nedbank/desktop/gt/en/aboutus/careers.html'] },
  { id: 'fnb', name: 'FNB', aliases: ['fnb', 'first national bank'], domains: ['fnb.co.za'], emailDomains: ['fnb.co.za'], careers: ['https://www.fnb.co.za/about-fnb/careers/index.html'] },
  { id: 'absa', name: 'Absa', aliases: ['absa'], domains: ['absa.co.za'], emailDomains: ['absa.co.za'], careers: ['https://www.absa.co.za/careers/'] },
  { id: 'standard-bank', name: 'Standard Bank', aliases: ['standard bank'], domains: ['standardbank.com', 'standardbank.co.za', 'studytrust.org.za'], emailDomains: ['standardbank.co.za', 'studytrust.org.za'], careers: ['https://www.standardbank.com/sbg/standard-bank-group/careers'] },
  { id: 'capitec', name: 'Capitec', aliases: ['capitec'], domains: ['capitecbank.co.za'], emailDomains: ['capitecbank.co.za'], careers: ['https://www.capitecbank.co.za/about-us/careers/'] },
  { id: 'discovery', name: 'Discovery', aliases: ['discovery'], domains: ['discovery.co.za'], emailDomains: ['discovery.co.za'], careers: ['https://www.discovery.co.za/corporate/careers'] },
  { id: 'woolworths', name: 'Woolworths', aliases: ['woolworths'], domains: ['woolworths.co.za'], emailDomains: ['woolworths.co.za'], careers: ['https://www.woolworths.co.za/content/howto/careers'] },
  { id: 'pick-n-pay', name: 'Pick n Pay', aliases: ['pick n pay', 'picknpay', 'pnp'], domains: ['pnp.co.za'], emailDomains: ['pnp.co.za'], careers: ['https://www.pnp.co.za/careers'] },
  { id: 'mtn', name: 'MTN', aliases: ['mtn', 'mtn foundation'], domains: ['mtn.co.za', 'mtn.com'], emailDomains: ['mtn.co.za', 'mtn.com'], careers: ['https://www.mtn.co.za/about-us/careers'] },
  { id: 'telkom', name: 'Telkom', aliases: ['telkom'], domains: ['telkom.co.za'], emailDomains: ['telkom.co.za'], careers: ['https://www.telkom.co.za/about_us/careers/'] },
  { id: 'investec', name: 'Investec', aliases: ['investec', 'investec limited'], domains: ['investec.com', 'investec.co.za', 'studytrust.org.za'], emailDomains: ['investec.com', 'investec.co.za', 'studytrust.org.za'], careers: ['https://studytrust.org.za/investec-high-school-bursary/'] },
  { id: 'deloitte', name: 'Deloitte', aliases: ['deloitte', 'deloitte touche tohmatsu'], domains: ['deloitte.com', 'joindeloitte.co.za'], emailDomains: ['deloitte.com'], careers: ['https://www.deloitte.com/za/en/careers.html'] },
  { id: 'bergrivier-municipality', name: 'Bergrivier Municipality', aliases: ['bergrivier municipality', 'bergrivier'], domains: ['bergmun.org.za'], emailDomains: ['bergmun.org.za'], careers: ['https://www.bergmun.org.za/'] },
  { id: 'funza-lushaka', name: 'Funza Lushaka', aliases: ['funza lushaka'], domains: ['education.gov.za'], emailDomains: ['dbe.gov.za'], careers: ['https://www.education.gov.za'] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

interface RegistryRow {
  id: string;
  name: string;
  aliases: string[];
  official_domains: string[];
  email_domains: string[];
  careers_urls: string[];
}

let remoteRegistry: { at: number; rows: Funder[] } | null = null;

async function loadRemoteRegistry(): Promise<{ rows: Funder[]; available: boolean }> {
  if (remoteRegistry && Date.now() - remoteRegistry.at < 5 * 60_000) {
    return { rows: remoteRegistry.rows, available: true };
  }
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !key) return { rows: [], available: false };
  try {
    const url = new URL('/rest/v1/verified_funders', baseUrl);
    url.search = new URLSearchParams({
      select: 'name,aliases,official_domains,email_domains,careers_urls',
      verification_status: 'eq.verified',
      limit: '250',
    }).toString();
    const response = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return { rows: [], available: false };
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return { rows: [], available: false };
    const rows = data.flatMap((item): Funder[] => {
      if (typeof item !== 'object' || item === null) return [];
      const row = item as Partial<RegistryRow>;
      if (typeof row.id !== 'string' ||
          typeof row.name !== 'string' ||
          !Array.isArray(row.aliases) || !row.aliases.every((v) => typeof v === 'string') ||
          !Array.isArray(row.official_domains) || !row.official_domains.every((v) => typeof v === 'string') ||
          !Array.isArray(row.email_domains) || !row.email_domains.every((v) => typeof v === 'string') ||
          !Array.isArray(row.careers_urls) || !row.careers_urls.every((v) => typeof v === 'string')) return [];
      return [{
        id: row.id,
        name: row.name,
        aliases: row.aliases,
        domains: row.official_domains,
        emailDomains: row.email_domains,
        careers: row.careers_urls,
      }];
    });
    remoteRegistry = { at: Date.now(), rows };
    return { rows, available: true };
  } catch {
    return { rows: [], available: false };
  }
}

function matchFunder(registry: Funder[], org: string, hosts: string[]): Funder | undefined {
  const o = norm(org);
  const byName = registry.find((f) => f.aliases.some((alias) => {
    const candidate = norm(alias);
    return candidate.length > 0 && ` ${o} `.includes(` ${candidate} `);
  }));
  if (byName) return byName;
  return registry.find((f) => hosts.some((h) => f.domains.some((d) => h === d || h.endsWith('.' + d))));
}

export async function findFunder(org: string, hosts: string[]): Promise<{ funder?: Funder; registryAvailable: boolean }> {
  const builtIn = matchFunder(FUNDERS, org, hosts);
  if (builtIn) return { funder: builtIn, registryAvailable: true };
  const remote = await loadRemoteRegistry();
  return {
    funder: matchFunder(remote.rows, org, hosts),
    registryAvailable: remote.available,
  };
}
