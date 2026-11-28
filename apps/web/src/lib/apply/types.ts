import type { ApplicationProfile } from '../types';

export type DocKey =
  | 'id' | 'passport' | 'matric_certificate' | 'results' | 'transcript' | 'school_report'
  | 'income' | 'address' | 'cv' | 'acceptance' | 'certificate' | 'parent1_id' | 'parent2_id' | 'other';

export type Profile = ApplicationProfile;
export type Flat = Record<string, string>;

export interface FieldMap { label?: string; selector?: string; value: string; type?: 'text' | 'select' | 'radio' | 'checkbox'; }
export interface UploadMap { doc: DocKey; selector?: string; label?: string; buttonText?: string; }
export interface Step { name: string; fields?: FieldMap[]; uploads?: UploadMap[]; final?: boolean; }
export interface Recipe { id: string; match: (url: string) => boolean; steps: Step[]; }

export const flatten = (p: Profile): Flat => {
  const isGuardianField = (key: string) => key.startsWith('parent1') || key.startsWith('parent2');
  const hasGuardianRecords = Array.isArray(p.guardians);
  const flat = Object.fromEntries(
    Object.entries(p).filter(([key, value]) =>
      ((!p.guardianNotApplicable && !hasGuardianRecords) || !isGuardianField(key)) &&
      typeof value === 'string' && value.trim(),
    ),
  ) as Flat;
  const applicantAddress = [
    p.street, p.residentialAddress, p.suburb, p.city, p.province, p.postalCode, p.country,
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0).join(', ');
  const guardians = p.guardianNotApplicable ? [] : Array.isArray(p.guardians) ? p.guardians : [];
  guardians.forEach((guardian, index) => {
    const number = index + 1;
    for (const [key, value] of Object.entries(guardian)) {
      if (key === 'sameAsApplicant') continue;
      const mappedValue = key === 'address' && guardian.sameAsApplicant ? applicantAddress : value;
      if (typeof mappedValue === 'string' && mappedValue.trim()) flat[`guardian${number}_${key}`] = mappedValue;
      if (number <= 2 && typeof mappedValue === 'string' && mappedValue.trim()) {
        const legacySuffix = key === 'fullName' ? 'Name' : key[0].toUpperCase() + key.slice(1);
        flat[`parent${number}${legacySuffix}`] = mappedValue;
        if (number === 1 && key === 'fullName' && !flat.kinName) flat.kinName = mappedValue;
        if (number === 1 && key === 'relationship' && !flat.kinRelationship) flat.kinRelationship = mappedValue;
        if (number === 1 && key === 'phone' && !flat.kinPhone) flat.kinPhone = mappedValue;
        if (number === 1 && key === 'email' && !flat.kinEmail) flat.kinEmail = mappedValue;
      }
    }
    if (guardian.sameAsApplicant && applicantAddress) {
      flat[`guardian${number}_address`] = applicantAddress;
      if (number <= 2) flat[`parent${number}Address`] = applicantAddress;
    }
  });
  const enteredName = [flat.firstName, flat.middleNames, flat.surname].filter(Boolean).join(' ');
  if (enteredName) flat.fullName = enteredName;
  if (!flat.street && flat.residentialAddress) flat.street = flat.residentialAddress;
  if (p.postalSame) {
    flat.postalAddress = [
      flat.street, flat.residentialAddress, flat.suburb, flat.city, flat.province, flat.postalCode, flat.country,
    ].filter(Boolean).join(', ');
  }
  return flat;
};
