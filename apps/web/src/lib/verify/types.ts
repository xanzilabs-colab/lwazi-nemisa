export type Level = "verified" | "caution" | "fake" | "unverified";
export type OpportunityKind = "Bursary" | "Scholarship" | "Learnership" | "Internship" | "Job" | "Other";
export type Severity = "good" | "warn" | "bad";

export interface Extracted {
  org: string;
  title: string;
  urls: string[];
  emails: string[];
  phones: string[];
  feeMentioned: boolean;
  feeAmount: string;
  closing: string;
  venue: string;
  kind: OpportunityKind;
  requirements: string[];
  summary: string;
  location: string;
  studyCountries: string[];
  sourceText: string;
}

export interface Signal {
  id: string;
  severity: Severity;
  label: string;
  evidence?: string;
  sourceUrl?: string;
}

export interface Funder {
  id: string;
  name: string;
  aliases: string[];
  domains: string[];
  emailDomains: string[];
  careers: string[];
}

export interface Mismatch {
  field: string;
  claimed: string;
  official: string;
}

export interface Compare {
  found: boolean;
  title: string;
  closing: string;
  feeRequired: boolean | null;
  venue: string;
  requirements: string[];
  summary: string;
  applyUrl: string;
  mismatches: Mismatch[];
}

export interface VerifiedSource {
  url: string;
  title: string;
  domain: string;
  retrievedAt: string;
  contentHash: string;
  redirects?: string[];
  role: "submitted" | "intermediary" | "crawled" | "application" | "official";
}

export interface OpportunityCard {
  id: string;
  organisation: string;
  title: string;
  description: string;
  type: string;
  requirements: string[];
  closingDate: string;
  location: string;
  officialSource: string;
  applyUrl: string;
  verificationStatus: Level;
}

export type VerifyCard = OpportunityCard & {
  custom: true;
  officialApplicationUrl: string;
  sourceUrl: string;
  lastChecked: string;
  opportunityType: OpportunityKind;
};

export interface VerifyResult {
  level: Level;
  reason: string;
  signals: Signal[];
  extracted: Extracted;
  sourceUrl?: string;
  sourceRetrievedAt?: string;
  sources: VerifiedSource[];
  checksNotCompleted: string[];
  compare?: Compare;
  card?: VerifyCard;
  ms: number;
}
