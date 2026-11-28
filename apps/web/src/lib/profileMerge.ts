import type { ApplicationProfile, GuardianProfile } from "./types";

const GUARDIAN_FIELDS = [
  "fullName", "relationship", "phone", "altPhone", "email", "idNumber", "address", "employmentStatus", "occupation",
] as const satisfies readonly (keyof GuardianProfile)[];

function mergeGuardian(
  existing: GuardianProfile,
  incoming: GuardianProfile,
  index: number,
  clearFields: ReadonlySet<string>,
): GuardianProfile {
  const merged = { ...existing };
  for (const key of GUARDIAN_FIELDS) {
    const value = incoming[key] ?? "";
    if (!value.trim() && !clearFields.has(`guardians.${index}.${key}`)) continue;
    merged[key] = value;
  }
  if (typeof incoming.sameAsApplicant === "boolean") {
    merged.sameAsApplicant = incoming.sameAsApplicant;
  }
  return merged;
}

export function mergeApplicationProfile(
  existing: ApplicationProfile,
  incoming: ApplicationProfile,
  clearFields: ReadonlySet<string> = new Set(),
): ApplicationProfile {
  const merged: ApplicationProfile = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    const previous = existing[key];
    if (typeof value === "string" && !value.trim() && !clearFields.has(key) && typeof previous === "string" && previous.trim()) {
      continue;
    }
    if (key === "guardians" && Array.isArray(value) && Array.isArray(previous)) {
      if (value.length < previous.length && !clearFields.has(key)) continue;
      if (clearFields.has(key)) {
        merged[key] = value;
        continue;
      }
      const currentGuardians = value as GuardianProfile[];
      const oldGuardians = previous as GuardianProfile[];
      merged[key] = currentGuardians.map((guardian, index) =>
        oldGuardians[index] ? mergeGuardian(oldGuardians[index], guardian, index, clearFields) : guardian,
      );
      continue;
    }
    merged[key] = value;
  }
  return merged;
}
