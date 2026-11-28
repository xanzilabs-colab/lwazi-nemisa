import type { ApplicationProfile } from "../types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9\s().-]{7,20}$/;

export interface ApplyStartReadiness {
  ready: boolean;
  missing: string[];
}

export function getApplyStartReadiness(
  profile: ApplicationProfile | undefined,
  documentKeys: string[],
): ApplyStartReadiness {
  const missing: string[] = [];
  const hasName = Boolean(
    profile?.fullName?.trim() ||
    (profile?.firstName?.trim() && profile?.surname?.trim()),
  );
  if (!hasName) missing.push("full name");
  if (!profile?.email || !EMAIL.test(profile.email.trim())) missing.push("valid email address");
  if (!profile?.phone || !PHONE.test(profile.phone.trim())) missing.push("valid mobile number");
  if (!documentKeys.includes("id")) missing.push("uploaded ID document");
  return { ready: missing.length === 0, missing };
}
