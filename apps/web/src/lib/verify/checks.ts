import type { Extracted, Funder, Signal } from './types';
import { FUNDERS } from './registry';
import { getDomain } from 'tldts';
import { safeFetchText } from './safe-url';
import { checkSafeBrowsing, safeBrowsingSignal } from './safeBrowsing';

const SHORTENERS = ['bit.ly', 'tinyurl.com', 'wa.me', 't.ly', 'cutt.ly', 'is.gd', 'rb.gy', 'shorturl.at', 'goo.gl', 'ow.ly'];
const FREE_MAIL = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'mail.com'];

export const host = (u: string) => {
  try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return ''; }
};
export const reg = (h: string) => {
  return getDomain(h) ?? h;
};
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export async function expand(u: string) {
  if (!SHORTENERS.includes(host(u))) return u;
  try { return (await safeFetchText(u, { timeoutMs: 3000 })).url; }
  catch { return u; }
}

async function domainAgeDays(d: string): Promise<number | null> {
  try {
    const r = await fetch('https://rdap.org/domain/' + d, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return null;
    const j = await r.json();
    const ev = (j.events || []).find((e: { eventAction: string }) => e.eventAction === 'registration');
    return ev ? Math.floor((Date.now() - new Date(ev.eventDate).getTime()) / 864e5) : null;
  } catch { return null; }
}

export async function buildSignals(ex: Extracted, urls: string[], funder?: Funder) {
  const sig: Signal[] = [];
  const hosts = urls.map(host).filter(Boolean);
  const regs = [...new Set(hosts.map(reg))];

  let lookalike = false;
  for (const d of regs) {
    const base = d.split('.')[0];
    for (const f of FUNDERS) {
      for (const fd of f.domains) {
        const fb = reg(fd).split('.')[0];
        if (reg(fd) !== d && fb.length >= 4 && (base.includes(fb) || lev(base, fb) <= 2)) lookalike = true;
      }
    }
  }
  if (lookalike) sig.push({ id: 'lookalike', severity: 'bad', label: 'The link imitates an official website but is a different domain' });

  const free = ex.emails.filter((e) => FREE_MAIL.includes(e.split('@')[1]?.toLowerCase()));
  if (free.length) sig.push({ id: 'freemail', severity: 'warn', label: 'Applications go to a free email address (' + free[0] + '); confirm it on the organisation’s official site' });

  if (funder) {
    const off = ex.emails.filter((e) => {
      const d = e.split('@')[1]?.toLowerCase();
      return d && !FREE_MAIL.includes(d) && !funder.emailDomains.some((fd) => d === fd || d.endsWith('.' + fd));
    });
    if (off.length) sig.push({ id: 'emaildomain', severity: 'warn', label: 'Email domain does not match ' + funder.name + ' (' + off[0] + ')' });
  }

  if (urls.some((u) => /wa\.me|chat\.whatsapp|t\.me|bit\.ly|tinyurl/i.test(u)))
    sig.push({ id: 'shortener', severity: 'warn', label: 'The apply link is a messaging or shortened link' });
  if (ex.feeMentioned) sig.push({ id: 'fee', severity: 'warn', label: 'The post asks for money' + (ex.feeAmount ? ' (' + ex.feeAmount + ')' : '') });

  const unofficial = regs.filter((d) => !funder || !funder.domains.some((fd) => reg(fd) === d));
  const [ages, sb] = await Promise.all([Promise.all(unofficial.slice(0, 3).map(domainAgeDays)), checkSafeBrowsing(urls)]);
  const young = ages.find((a) => a !== null && a < 180);
  if (young !== undefined && young !== null) sig.push({ id: 'young', severity: 'warn', label: 'The website was registered only ' + young + ' days ago' });
  const safeBrowsingWarning = safeBrowsingSignal(sb, urls.length > 0);
  if (safeBrowsingWarning) sig.push(safeBrowsingWarning);

  if (!sig.length) sig.push({ id: 'clean', severity: 'good', label: 'No warning signs in the links or contact details' });
  return sig;
}
