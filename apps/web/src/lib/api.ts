import type {
  CheckRequest,
  CheckResponse,
  ChecklistResponse,
  EligibilityResponse,
  Health,
  IssuedPoster,
  Issuer,
  IssuerAlert,
  IssuerPosterRecord,
  RadarCluster,
  RadarStats,
  VerifyResponse,
} from "./types";
import { useVulaStore } from "./store";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getApiBase(): string {
  if (typeof window === "undefined") return DEFAULT_API_BASE;
  const configured = useVulaStore.getState().settings.apiBase.trim();
  return (configured || DEFAULT_API_BASE).replace(/\/+$/, "");
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  admin = false,
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (admin) {
    const token = useVulaStore.getState().settings.adminToken;
    if (!token) throw new ApiError("Add the admin token in Settings to use this action.");
    headers.set("x-vula-admin", token);
  }

  try {
    const response = await fetch(`${getApiBase()}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as
      | (Record<string, unknown> & T)
      | null;
    if (!response.ok) {
      const detail = typeof body?.error === "string" ? body.error : `Request failed (${response.status}).`;
      throw new ApiError(detail, response.status);
    }
    if (body === null) throw new ApiError("Lwazi returned an unreadable response.");
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("Lwazi took too long to respond. Try again or check your connection.");
    }
    throw new ApiError("Cannot reach Lwazi. Using offline check.");
  } finally {
    window.clearTimeout(timeout);
  }
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  health: () => request<Health>("/api/health"),
  check: (body: CheckRequest) => request<CheckResponse>("/api/check", json(body)),
  eligibility: (body: { marks: Record<string, number>; province?: string; household_income?: number }) =>
    request<EligibilityResponse>("/api/eligibility", json(body)),
  checklist: (kind: string, documents?: string[]) =>
    request<ChecklistResponse>("/api/checklist", json({ kind, documents })),
  verify: (code: string) => request<VerifyResponse>(`/api/verify/${encodeURIComponent(code)}`),
  radarFeed: () => request<RadarCluster[]>("/api/radar/feed"),
  radarStats: () => request<RadarStats>("/api/radar/stats"),
  confirmRadar: (cluster_id: number, by: string) =>
    request<{ ok: boolean }>("/api/radar/confirm", json({ cluster_id, by }), true),
  resetRadar: () => request<{ ok: boolean }>("/api/radar/reset", json({}), true),
  issuers: () => request<Issuer[]>("/api/issuers"),
  registerIssuer: (body: Pick<Issuer, "name" | "kind" | "domain" | "contact_email">) =>
    request<Issuer>("/api/issuers", json(body)),
  createPoster: (issuerId: number, body: { title: string; deadline?: string; url?: string }) =>
    request<IssuedPoster>(`/api/issuers/${issuerId}/posters`, json(body)),
  posters: (issuerId: number) => request<IssuerPosterRecord[]>(`/api/issuers/${issuerId}/posters`),
  revokePoster: (posterId: number) => request<{ ok: boolean }>(`/api/posters/${posterId}/revoke`, json({})),
  alerts: (issuerId: number) => request<IssuerAlert[]>(`/api/issuers/${issuerId}/alerts`),
};
