// API types for the VULA AI service. Copy into apps/web/src/lib/types.ts. Mirrors docs/API_CONTRACT.md exactly.
export type Verdict = 'verified' | 'needs_verification' | 'suspicious' | 'confirmed_scam';
export interface Evidence { check: string; result: string; source: string; date: string }
export interface Contact { name: string; number: string }
export interface StampResult {
  valid: boolean; reason: string; closed?: boolean; issuer?: string; issuer_id?: number;
  title?: string; deadline?: string | null; url?: string; domain?: string;
}
export interface Requirements {
  min_aps: number | null; subjects: Record<string, number>; province: string | null;
  age_min: number | null; age_max: number | null; documents: string[];
}
export interface WarningCard { headline: string; red_flags: string[]; do: string[]; hotline: string; date: string; disclaimer: string }
export interface Eligibility { status: 'qualify' | 'close' | 'not_yet' | 'unknown'; met: string[]; gaps: string[]; missing_documents: string[] }
export interface CheckResponse {
  verdict: Verdict; reasons: string[]; evidence: Evidence[]; next_steps: string[]; contacts: Contact[];
  signal_band: 'low' | 'medium' | 'high' | null;   // NEVER show a percentage to users
  trafficking_risk: boolean;
  languages_found: string[]; translated: boolean; english_view: string | null;
  claims: { employer: string | null; opportunity_type: 'job' | 'learnership' | 'bursary' | 'internship' | 'study' | 'other';
            deadline: string | null; domains: string[]; emails: string[]; phones: string[]; contact_channels: string[]; requirements: Requirements };
  stamp: StampResult | null;
  radar: { cluster_id: number; repeat: boolean; seen: number; why: string | null } | null;
  checklist: { item: string; done: boolean }[] | null;
  notes: string[];
  trusted_adult_message?: string; trusted_adult_prompt?: boolean; warning_card?: WarningCard; eligibility?: Eligibility;
}
export interface CheckRequest {
  text?: string; image_base64?: string; mime?: string;
  profile?: Profile; under18?: boolean; store_radar?: boolean; seed?: boolean; debug?: boolean;
}
export interface Profile { marks?: Record<string, number>; age?: number; province?: string; household_income?: number; documents_ready?: string[] }
export interface CourseRow { id: string; institution: string; course: string; field: string; type: string; province: string; min_aps: number;
  duration_years: number; funding: string; gaps: string[]; aps_gap: number }
export interface EligibilityResponse {
  aps: { aps: number; counted: { subject: string; percent: number; points: number }[]; note: string };
  courses: { aps: number; realistic: CourseRow[]; stretch: CourseRow[]; not_yet: CourseRow[]; disclaimer: string };
}
export interface Issuer { id: number; name: string; kind: string; domain: string; contact_email: string; status: string; created: number }
export interface IssuedPoster { poster_id: number; issuer_id: number; title: string; deadline: string | null; url: string; stamp_code: string; verify_url: string }
export interface IssuerAlert { id: number; issuer_id: number; cluster_id: number; snippet: string; created: number }
export interface RadarCluster { id: number; count: number; sample: string; seed: boolean; confirmed: boolean; languages: string[]; top_flags: string[];
  flagged_share: number; linked_by_contact: number; first_seen: number; last_seen: number }
export interface RadarStats { checks: number; campaigns: number; repeat_campaigns: number; posters_in_repeats: number; languages: string[] }
export interface Health { ok: boolean; scam_model_loaded: boolean; translation: boolean; embedder: 'stub' | 'huggingface'; gemini: boolean }
