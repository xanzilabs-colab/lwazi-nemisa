export type Level = 'verified' | 'caution' | 'fake' | 'unverified';

export interface Extracted {
  org: string; title: string; urls: string[]; emails: string[]; phones: string[];
  feeMentioned: boolean; feeAmount: string; closing: string; venue: string;
  kind: 'Bursary' | 'Learnership' | 'Internship' | 'Job' | 'Other';
  requirements: string[]; summary: string;
}
export interface Funder { name: string; aliases: string[]; domains: string[]; emailDomains: string[]; careers: string[]; }
export interface Signal { id: string; label: string; severity: 'good' | 'warn' | 'bad'; }
export interface Compare {
  found: boolean; title: string; closing: string; feeRequired: boolean | null; venue: string;
  requirements: string[]; summary: string; applyUrl: string;
  mismatches: { field: string; claimed: string; official: string }[];
}
export type VerifyCard = [string, string, string, string, string, number, string, string, string] & {
  id: string;
  custom: true;
  applyUrl: string;
  officialApplicationUrl: string;
  sourceUrl: string;
  verificationStatus: 'verified';
  lastChecked: string;
  requirements: string[];
  description: string;
  location: string;
  opportunityType: Extracted['kind'];
  closingDate: string;
};

export interface VerifyResult {
  level: Level; reason: string; signals: Signal[]; extracted: Extracted;
  sourceUrl?: string; sourceRetrievedAt?: string;
  sources: { url: string; role: 'submitted' | 'official'; retrievedAt: string }[];
  checksNotCompleted: string[];
  compare?: Compare; card?: VerifyCard; ms: number;
}
