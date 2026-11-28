import type { AppData, ApplicationProfile, Profile } from "./types";

export type GoalPreferences = {
  goals: string[];
  where: "za" | "africa" | "abroad";
  countries: string[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseApplicationProfile(value: unknown): ApplicationProfile | undefined {
  if (!isRecord(value)) return undefined;
  for (const [key, field] of Object.entries(value)) {
    if (key === "guardians") {
      if (!Array.isArray(field) || field.length > 5 || field.some((guardian) => !isRecord(guardian))) return undefined;
    } else if (typeof field !== "string" && typeof field !== "boolean" && field !== undefined) {
      return undefined;
    }
  }
  return value as ApplicationProfile;
}

export function parseProfile(value: unknown): Profile | undefined {
  if (!isRecord(value)) return undefined;
  const marks: Record<string, number> = {};
  if (value.marks !== undefined) {
    if (!isRecord(value.marks)) return undefined;
    for (const [subject, mark] of Object.entries(value.marks)) {
      if (subject.length > 100 || typeof mark !== "number" || !Number.isFinite(mark) || mark < 0 || mark > 100) return undefined;
      marks[subject] = mark;
    }
  }
  const profile: Profile = { marks };
  if (typeof value.age === "number" && Number.isFinite(value.age)) profile.age = value.age;
  if (typeof value.province === "string") profile.province = value.province;
  if (typeof value.household_income === "number" && Number.isFinite(value.household_income)) {
    profile.household_income = value.household_income;
  }
  if (Array.isArray(value.documents_ready) && value.documents_ready.every((item) => typeof item === "string")) {
    profile.documents_ready = value.documents_ready;
  }
  const goals = parseGoals(value.goals);
  if (goals) profile.goals = goals;
  const applicationProfile = parseApplicationProfile(value.application_profile);
  if (applicationProfile) profile.application_profile = applicationProfile;
  if (isRecord(value.progress) && Object.values(value.progress).every((step) => typeof step === "number" && Number.isFinite(step))) {
    profile.progress = value.progress as Record<string, number>;
  }
  return profile;
}

export function parseGoals(value: unknown): GoalPreferences | undefined {
  if (!isRecord(value) ||
      !Array.isArray(value.goals) || !value.goals.every((goal) => typeof goal === "string") ||
      !Array.isArray(value.countries) || !value.countries.every((country) => typeof country === "string") ||
      (value.where !== "za" && value.where !== "africa" && value.where !== "abroad")) return undefined;
  return { goals: value.goals, where: value.where, countries: value.countries };
}

export function mergeGoals(local: GoalPreferences | undefined, cloud: GoalPreferences | undefined): GoalPreferences {
  const fallback: GoalPreferences = { goals: [], where: "za", countries: [] };
  const localValue = local ?? fallback;
  const cloudValue = cloud ?? fallback;
  return {
    goals: [...new Set([...cloudValue.goals, ...localValue.goals])],
    where: local?.where ?? cloudValue.where,
    countries: [...new Set([...cloudValue.countries, ...localValue.countries])],
  };
}

export function shouldMergeLocalData(localOwnerId: string | null, accountId: string): boolean {
  return !localOwnerId || localOwnerId === accountId;
}

export function mergeProfiles(local: Profile | undefined, cloud: Profile | undefined): Profile {
  const localValue = local ?? {};
  const cloudValue = cloud ?? {};
  return {
    ...cloudValue,
    ...localValue,
    marks: { ...cloudValue.marks, ...localValue.marks },
    documents_ready: [...new Set([...(cloudValue.documents_ready ?? []), ...(localValue.documents_ready ?? [])])],
    application_profile: { ...cloudValue.application_profile, ...localValue.application_profile },
    goals: mergeGoals(localValue.goals, cloudValue.goals),
    progress: { ...cloudValue.progress, ...localValue.progress },
  };
}

export function combineAppData(local: AppData | undefined, cloud: AppData): AppData {
  const merge = <T extends { id: string }>(first: T[], second: T[]) => {
    const byId = new Map(second.map((row) => [row.id, row]));
    for (const row of first) byId.set(row.id, row);
    return [...byId.values()];
  };
  return {
    profile: mergeProfiles(local?.profile, cloud.profile),
    checklists: merge(local?.checklists ?? [], cloud.checklists),
    checkHistory: merge(local?.checkHistory ?? [], cloud.checkHistory),
  };
}
