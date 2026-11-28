import type { Compare, Extracted, Level, Signal } from './types';
import type { Verdict } from '../types';

export function toSavedVerdict(level: Level): Verdict {
  if (level === 'verified') return 'verified';
  if (level === 'fake') return 'confirmed_scam';
  return 'needs_verification';
}

export function decide(sig: Signal[], ex: Extracted, cmp: Compare | null, modelScore: number | null): { level: Level; reason: string } {
  const bad = sig.filter((s) => s.severity === 'bad').length;
  const warn = sig.filter((s) => s.severity === 'warn').length;

  if (sig.some((s) => s.id === 'lookalike' || s.id === 'safebrowsing'))
    return { level: 'fake', reason: 'The link is a fake or dangerous copy of a real website. Do not apply.' };
  if (cmp?.found && ex.feeMentioned && cmp.feeRequired === false)
    return { level: 'fake', reason: 'The post asks for money, but the official page says applying is free. Do not pay.' };
  if (cmp?.found) {
    if (bad > 0) return { level: 'caution', reason: 'The opportunity exists, but this post has warning signs. Only use the official site.' };
    if (cmp.mismatches.length) return { level: 'caution', reason: 'The opportunity exists, but some details in the post do not match the official page.' };
    if (warn > 0) return { level: 'caution', reason: 'The opportunity exists, but this post has details that need checking. Only use the official site.' };
    return { level: 'verified', reason: 'We found this on the official website and the details match.' };
  }
  if (bad >= 2) return { level: 'caution', reason: 'Multiple serious warning signs were found. Do not proceed until the organisation is independently confirmed.' };
  if (bad > 0 || warn >= 2 || (modelScore !== null && modelScore >= 0.5)) return { level: 'caution', reason: 'We could not find this on an official website, and there are warning signs. Pursue with caution.' };
  return { level: 'unverified', reason: "We could not find an official source for this. That does not prove it is fake. Check the funder's own website." };
}
