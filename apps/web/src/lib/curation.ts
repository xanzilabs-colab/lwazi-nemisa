import type { Listing } from "./opportunities";

export interface ListingPreferences {
  marks: Record<string, number>;
  average: number | null;
  fields: string[];
  goals: string[];
  where: "za" | "africa" | "abroad";
  countries: string[];
}

export function calculateMarksAverage(marks: Record<string, number>): number | null {
  const gradedMarks = Object.entries(marks)
    .filter(([subject, mark]) => !/life orientation/i.test(subject) && Number.isFinite(mark) && mark >= 0 && mark <= 100)
    .map(([, mark]) => mark);
  return gradedMarks.length
    ? Math.round(gradedMarks.reduce((sum, mark) => sum + mark, 0) / gradedMarks.length)
    : null;
}

export function curateListings<T extends Listing>(listings: T[], preferences: ListingPreferences): T[] {
  const average = preferences.average ?? calculateMarksAverage(preferences.marks);
  const marksBySubject = new Map(
    Object.entries(preferences.marks).map(([subject, mark]) => [subject.trim().toLocaleLowerCase(), mark]),
  );

  const academicallyEligible = listings.filter((listing) => {
    const curation = listing.curation;
    if (!curation) return false;
    if (average === null || average < curation.minimumAverage) return false;
    return !Object.entries(curation.subjectMinimums ?? {}).some(([subject, minimum]) => {
      const mark = marksBySubject.get(subject.trim().toLocaleLowerCase());
      return mark === undefined || !Number.isFinite(mark) || mark < minimum;
    });
  });

  const fieldMatches = academicallyEligible.filter((listing) => {
    const curation = listing.curation;
    if (!curation) return false;
    if (preferences.fields.length && !curation.fields.some((field) => preferences.fields.includes(field))) return false;
    return !((preferences.fields.length || preferences.goals.length) && curation.fields.includes("*"));
  });

  const goalMatches = fieldMatches.filter((listing) =>
    preferences.goals.every((goal) => listing.curation?.goals.includes(goal)),
  );

  return goalMatches.filter((listing) => {
    const curation = listing.curation;
    if (!curation) return false;
    const locationMatches = preferences.where === "africa"
      ? curation.region === "africa" || curation.region === "za"
      : curation.region === preferences.where;
    if (!locationMatches) return false;
    return preferences.where !== "abroad" || !preferences.countries.length ||
      Boolean(curation.countries?.some((country) => preferences.countries.includes(country)));
  });
}
