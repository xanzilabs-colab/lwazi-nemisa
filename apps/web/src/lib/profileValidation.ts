import type { ApplicationProfile } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9\s().-]{7,20}$/;

export function isValidSouthAfricanId(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false;
  const month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  const year = Number(value.slice(0, 2));
  const validDate = [1900 + year, 2000 + year].some((candidate) => {
    const date = new Date(candidate, month - 1, day);
    return date.getFullYear() === candidate && date.getMonth() === month - 1 && date.getDate() === day;
  });
  if (!validDate) return false;
  let oddDigits = 0;
  for (let index = 0; index < 12; index += 2) oddDigits += Number(value[index]);
  const doubled = String(Number(value.slice(1, 12).split("").filter((_, index) => index % 2 === 0).join("")) * 2);
  const evenDigits = [...doubled].reduce((sum, digit) => sum + Number(digit), 0);
  return (10 - ((oddDigits + evenDigits) % 10)) % 10 === Number(value[12]);
}

export function validateApplicationProfile(profile: ApplicationProfile): string | null {
  if (profile.dob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(profile.dob)) return "Enter your date of birth using a valid date.";
    const [year, month, day] = profile.dob.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date > new Date()) {
      return "Enter a valid date of birth that is not in the future.";
    }
  }
  for (const [label, value] of [["Overall average", profile.overallAverage ?? profile.average]] as const) {
    if (value && (!/^\d{1,3}(\.\d{1,2})?$/.test(value) || Number(value) < 0 || Number(value) > 100)) {
      return `${label} must be a percentage from 0 to 100.`;
    }
  }
  for (const [label, value] of [
    ["Email", profile.email],
    ["Next-of-kin email", profile.kinEmail],
    ["Guardian email", profile.parent1Email],
    ["Guardian email", profile.parent2Email],
  ] as const) {
    if (value && !EMAIL.test(value)) return `Enter a valid ${label.toLowerCase()} address.`;
  }
  for (const [label, value] of [
    ["Mobile number", profile.phone],
    ["Alternative contact number", profile.altPhone],
    ["Next-of-kin phone", profile.kinPhone],
    ["Guardian phone", profile.parent1Phone],
    ["Guardian phone", profile.parent2Phone],
  ] as const) {
    if (value && !PHONE.test(value)) return `Enter a valid ${label.toLowerCase()}, including the country code if needed.`;
  }
  for (const [label, value] of [
    ["South African ID number", profile.idNumber],
    ["Guardian ID number", profile.parent1IdNumber],
    ["Guardian ID number", profile.parent2IdNumber],
  ] as const) {
    if (value && !isValidSouthAfricanId(value)) return `Enter a valid 13-digit ${label.toLowerCase()} or leave it blank if it is not required.`;
  }
  for (const guardian of profile.guardians ?? []) {
    if (guardian.email && !EMAIL.test(guardian.email)) return "Enter a valid guardian email address.";
    if (guardian.phone && !PHONE.test(guardian.phone)) return "Enter a valid guardian telephone number.";
    if (guardian.altPhone && !PHONE.test(guardian.altPhone)) return "Enter a valid guardian alternative telephone number.";
    if (guardian.idNumber && !isValidSouthAfricanId(guardian.idNumber)) {
      return "Enter a valid 13-digit guardian ID number or leave it blank if it is not required.";
    }
  }
  return null;
}
