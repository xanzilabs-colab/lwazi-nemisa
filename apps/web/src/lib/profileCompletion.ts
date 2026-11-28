import type { ApplicationProfile } from "./types";

export type ProfileDocumentKey =
  | "id" | "passport" | "matric_certificate" | "results" | "transcript"
  | "school_report" | "cv" | "address" | "acceptance" | "certificate";

export interface ProfileCompletion {
  percent: number;
  sections: { id: string; label: string; complete: boolean }[];
}

export function getProfileCompletion(
  profile: ApplicationProfile,
  marks: Record<string, number>,
  documents: Partial<Record<ProfileDocumentKey, boolean>>,
): ProfileCompletion {
  const nameComplete = Boolean((profile.firstName && profile.surname) || profile.fullName);
  const addressComplete = Boolean(
    (profile.residentialAddress || profile.street) && profile.city && profile.province && profile.country,
  );
  const academicComplete = Boolean(
    (profile.school || profile.educationLevel || profile.highestQualification) &&
    (Object.keys(marks).length > 0 || profile.highestQualification || profile.matricStatus),
  );
  const guardiansComplete = Boolean(
    profile.guardianNotApplicable ||
    (profile.guardians?.some((guardian) => guardian.fullName?.trim() && guardian.relationship?.trim())) ||
    profile.parent1Name,
  );
  const documentsComplete = Boolean(
    (documents.id || documents.passport) &&
    (documents.matric_certificate || documents.results || documents.transcript || documents.school_report),
  );
  const sections = [
    { id: "personal", label: "Personal and contact details", complete: nameComplete && Boolean(profile.email && profile.phone) },
    { id: "address", label: "Residential and postal address", complete: addressComplete },
    { id: "academic", label: "Academic information", complete: academicComplete },
    { id: "guardians", label: "Parent or guardian details", complete: guardiansComplete },
    { id: "documents", label: "Required supporting documents", complete: documentsComplete },
  ];
  return {
    percent: Math.round((sections.filter((section) => section.complete).length / sections.length) * 100),
    sections,
  };
}
