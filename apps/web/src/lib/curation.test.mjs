import assert from "node:assert/strict";
import test from "node:test";
import { calculateMarksAverage, curateListings } from "./curation.ts";
import { allDemoListings } from "./opportunities.ts";

const emptyPreferences = {
  marks: {},
  average: null,
  fields: [],
  goals: [],
  where: "za",
  countries: [],
};

test("calculates the average without Life Orientation", () => {
  assert.equal(calculateMarksAverage({
    Mathematics: 80,
    English: 70,
    "Life Orientation": 100,
  }), 75);
  assert.equal(calculateMarksAverage({ "Life Orientation": 90 }), null);
});

test("curates abroad listings by average, subject marks, field, goal, and country", () => {
  const preferences = {
    ...emptyPreferences,
    marks: { Mathematics: 60 },
    average: 75,
    fields: ["IT and computer science"],
    goals: ["Work in tech"],
    where: "abroad",
    countries: ["UK"],
  };
  const matches = curateListings(allDemoListings, preferences);
  assert(matches.some((listing) => listing.id === "demo-curated-tech-uk"));
  assert(!matches.some((listing) => listing.id.startsWith("demo-flex-open-")));
  assert(!matches.some((listing) => listing.id === "demo-curated-finance-uk"));
});

test("hides listings below sample minimums or without required subject marks", () => {
  const preferences = {
    ...emptyPreferences,
    marks: { Mathematics: 50 },
    average: 59,
    fields: ["IT and computer science"],
    goals: ["Work in tech"],
    where: "abroad",
    countries: ["UK"],
  };
  const belowAverage = curateListings(allDemoListings, preferences);
  assert(!belowAverage.some((listing) => listing.id === "demo-curated-tech-uk"));
  assert.equal(belowAverage.length, 0);

  const missingSubject = curateListings(allDemoListings, {
    ...preferences,
    average: 80,
    marks: {},
  });
  assert(!missingSubject.some((listing) => listing.id === "demo-curated-tech-uk"));
  assert.equal(missingSubject.length, 0);
});

test("requires listings to match every selected goal", () => {
  const degreeOnly = curateListings(allDemoListings, {
    ...emptyPreferences,
    average: 80,
    marks: { Mathematics: 80, "Physical Sciences": 80 },
    goals: ["Get a degree"],
  });
  assert(degreeOnly.some((listing) => listing.id === "demo-sasol-study"));

  const degreeAndTech = curateListings(allDemoListings, {
    ...emptyPreferences,
    average: 80,
    marks: { Mathematics: 80, "Physical Sciences": 80 },
    goals: ["Get a degree", "Work in tech"],
  });
  assert(!degreeAndTech.some((listing) => listing.id === "demo-sasol-study"));
  assert(degreeAndTech.some((listing) => listing.id === "demo-telkom"));
  assert(!degreeAndTech.some((listing) => listing.id.startsWith("demo-flex-open-")));
  assert(degreeAndTech.every((listing) =>
    ["Get a degree", "Work in tech"].every((goal) => listing.curation.goals.includes(goal)),
  ));
});

test("requires marks and returns no listings when fields conflict with goals", () => {
  const missingMarks = curateListings(allDemoListings, {
    ...emptyPreferences,
    fields: ["IT and computer science"],
    goals: ["Work in tech"],
  });
  assert.equal(missingMarks.length, 0);

  const conflictingPreferences = curateListings(allDemoListings, {
    ...emptyPreferences,
    average: 80,
    marks: { Mathematics: 80, "Physical Sciences": 80 },
    fields: ["Engineering"],
    goals: ["Become a teacher"],
  });
  assert.equal(conflictingPreferences.length, 0);
});

test("Africa location includes South African and regional matches", () => {
  const matches = curateListings(allDemoListings, {
    ...emptyPreferences,
    fields: ["Engineering"],
    goals: ["Get a degree"],
    where: "africa",
    average: 80,
    marks: { Mathematics: 70, "Physical Sciences": 70 },
  });
  assert(matches.some((listing) => listing.id === "demo-curated-engineering-africa"));
  assert(matches.some((listing) => listing.curation.region === "za"));
});

test("does not use broad demos to bypass fields, goals, or country preferences", () => {
  const customFieldMatch = curateListings(allDemoListings, {
    ...emptyPreferences,
    average: 80,
    fields: ["Astronomy and space science"],
    goals: ["Get a degree"],
  });
  assert.equal(customFieldMatch.length, 0);

  const otherCountryMatch = curateListings(allDemoListings, {
    ...emptyPreferences,
    average: 80,
    fields: ["IT and computer science"],
    goals: ["Study abroad"],
    where: "abroad",
    countries: ["Other"],
  });
  assert.equal(otherCountryMatch.length, 0);
});

test("all built-in listings have unique IDs and demo curation metadata", () => {
  assert.equal(new Set(allDemoListings.map((listing) => listing.id)).size, allDemoListings.length);
  assert(allDemoListings.every((listing) => listing.curation));
  assert(allDemoListings.every((listing) => listing.apply_url === "/mock-funder"));
});
