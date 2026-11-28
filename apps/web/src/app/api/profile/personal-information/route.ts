import { authenticateRequest } from "@/lib/serverAuth";
import { validateApplicationProfile } from "@/lib/profileValidation";
import { mergeApplicationProfile } from "@/lib/profileMerge";
import type { ApplicationProfile } from "@/lib/types";

export const runtime = "nodejs";

const STRING_FIELDS = new Set([
  "firstName", "middleNames", "surname", "preferredName", "fullName", "idNumber", "passportNumber",
  "dob", "gender", "nationality", "citizenship", "email", "phone", "altPhone", "maritalStatus",
  "populationGroup", "homeLanguage", "residentialAddress", "street", "suburb", "city", "province",
  "postalCode", "country", "postalAddress", "kinName", "kinRelationship", "kinPhone", "kinEmail", "kinAddress",
  "parent1Name", "parent1IdNumber", "parent1Phone", "parent1Email", "parent1Occupation",
  "parent2Name", "parent2IdNumber", "parent2Phone", "parent2Email", "educationLevel", "school",
  "highestQualification", "qualificationYear", "matricStatus", "matricYear", "average", "overallAverage",
  "academicAchievements", "additionalQualifications", "fieldOfInterest", "employmentStatus",
  "workExperience", "skills", "languages", "careerInterests", "preferredStudyFields",
  "preferredInstitutions", "preferredProvinces", "studyGoals",
]);
const BOOLEAN_FIELDS = new Set(["postalSame", "guardianNotApplicable"]);
const GUARDIAN_FIELDS = new Set([
  "fullName", "relationship", "phone", "altPhone", "email", "idNumber", "address", "employmentStatus", "occupation",
]);
const GUARDIAN_BOOLEAN_FIELDS = new Set(["sameAsApplicant"]);
function cleanProfile(value: unknown): { profile: Record<string, unknown> | null; error?: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { profile: null, error: "Application profile must be an object." };
  }
  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(input)) {
    if (STRING_FIELDS.has(key)) {
      if (typeof field !== "string" || field.length > 3000) return { profile: null, error: `Invalid value for ${key}.` };
      output[key] = field.trim();
    } else if (BOOLEAN_FIELDS.has(key)) {
      if (typeof field !== "boolean") return { profile: null, error: `Invalid value for ${key}.` };
      output[key] = field;
    } else if (key === "guardians") {
      if (!Array.isArray(field) || field.length > 5) return { profile: null, error: "Add no more than five guardians." };
      const guardians: Record<string, string | boolean>[] = [];
      for (const guardian of field) {
        if (typeof guardian !== "object" || guardian === null || Array.isArray(guardian)) {
          return { profile: null, error: "A guardian record is invalid." };
        }
        const record: Record<string, string | boolean> = {};
        for (const [guardianKey, guardianValue] of Object.entries(guardian)) {
          if (GUARDIAN_BOOLEAN_FIELDS.has(guardianKey)) {
            if (typeof guardianValue !== "boolean") return { profile: null, error: "A guardian address preference is invalid." };
            record[guardianKey] = guardianValue;
            continue;
          }
          if (!GUARDIAN_FIELDS.has(guardianKey)) continue;
          if (typeof guardianValue !== "string" || guardianValue.length > 1000) {
            return { profile: null, error: "A guardian field is invalid." };
          }
          record[guardianKey] = guardianValue.trim();
        }
        guardians.push(record);
      }
      output.guardians = guardians;
    }
  }

  const validationError = validateApplicationProfile(output as ApplicationProfile);
  if (validationError) return { profile: null, error: validationError };
  return { profile: output };
}

function cleanMarks(value: unknown): Record<string, number> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 30) return null;
  const marks: Record<string, number> = {};
  for (const [subject, mark] of entries) {
    if (subject.length > 100 || typeof mark !== "number" || !Number.isFinite(mark) || mark < 0 || mark > 100) return null;
    marks[subject] = mark;
  }
  return marks;
}

export async function GET(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in to load your cloud profile." }, { status: 401 });
  const { data, error } = await auth.client.from("profiles")
    .select("application_profile,marks,province").eq("user_id", auth.user.id).maybeSingle();
  if (error) return Response.json({ error: "Could not load your saved profile." }, { status: 500 });
  return Response.json({
    applicationProfile: data?.application_profile ?? {},
    marks: data?.marks ?? {},
    province: data?.province ?? "",
  });
}

export async function PATCH(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in to save your profile to Supabase." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: "Invalid profile update." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid profile update." }, { status: 400 });
  }

  const { data: current, error: loadError } = await auth.client.from("profiles")
    .select("application_profile,marks,province,household_income,documents_ready,goals,progress")
    .eq("user_id", auth.user.id).maybeSingle();
  if (loadError) return Response.json({ error: "Could not load existing profile data." }, { status: 500 });

  const updates: Record<string, unknown> = {
    user_id: auth.user.id,
    marks: current?.marks ?? {},
    province: current?.province ?? null,
    household_income: current?.household_income ?? null,
    documents_ready: current?.documents_ready ?? [],
    goals: current?.goals ?? { goals: [], where: "za", countries: [] },
    application_profile: typeof current?.application_profile === "object" &&
      current.application_profile !== null && !Array.isArray(current.application_profile)
      ? current.application_profile
      : {},
    progress: current?.progress ?? {},
    updated_at: new Date().toISOString(),
  };
  const clearFieldsValue = body.clearFields;
  if (clearFieldsValue !== undefined && (!Array.isArray(clearFieldsValue) || clearFieldsValue.length > 100)) {
    return Response.json({ error: "Invalid profile fields to clear." }, { status: 400 });
  }
  const clearFields = new Set(
    (Array.isArray(clearFieldsValue) ? clearFieldsValue : [])
      .filter((key): key is string => typeof key === "string")
      .filter((key) => STRING_FIELDS.has(key) || BOOLEAN_FIELDS.has(key) || key === "guardians" || key === "marks" || key === "province" ||
        /^guardians\.\d+\.(fullName|relationship|phone|altPhone|email|idNumber|address|employmentStatus|occupation)$/.test(key)),
  );
  if (Object.hasOwn(body, "applicationProfile")) {
    const cleaned = cleanProfile(body.applicationProfile);
    if (!cleaned.profile) return Response.json({ error: cleaned.error }, { status: 400 });
    const storedProfile = updates.application_profile as Record<string, unknown>;
    updates.application_profile = mergeApplicationProfile(
      storedProfile as ApplicationProfile,
      cleaned.profile as ApplicationProfile,
      clearFields,
    );
  }
  if (Object.hasOwn(body, "marks")) {
    const marks = cleanMarks(body.marks);
    if (!marks) return Response.json({ error: "Marks must be between 0 and 100." }, { status: 400 });
    const storedMarks = updates.marks;
    updates.marks = Object.keys(marks).length === 0 && !clearFields.has("marks") &&
      typeof storedMarks === "object" && storedMarks !== null && Object.keys(storedMarks).length > 0
      ? storedMarks
      : marks;
  }
  if (Object.hasOwn(body, "province")) {
    if (typeof body.province !== "string" || body.province.length > 100) {
      return Response.json({ error: "Enter a valid province." }, { status: 400 });
    }
    const province = body.province.trim();
    if (province) updates.province = province;
    else if (clearFields.has("province")) updates.province = null;
  }
  const { error } = await auth.client.from("profiles").upsert(updates, { onConflict: "user_id" });
  if (error) return Response.json({ error: "Could not save your profile. Please try again." }, { status: 500 });
  return Response.json({ ok: true, savedAt: updates.updated_at });
}
