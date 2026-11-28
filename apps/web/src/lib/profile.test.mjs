import assert from "node:assert/strict";
import test from "node:test";
import { isValidSouthAfricanId, validateApplicationProfile } from "./profileValidation.ts";
import { mergeApplicationProfile } from "./profileMerge.ts";
import { getProfileCompletion } from "./profileCompletion.ts";
import { flatten } from "./apply/types.ts";
import { getApplyStartReadiness } from "./apply/readiness.ts";
import { normalizeApplyTarget } from "./apply/request.ts";

test("validates South African ID checksums and impossible dates", () => {
  assert.equal(isValidSouthAfricanId("8001015009087"), true);
  assert.equal(isValidSouthAfricanId("8002315009087"), false);
  assert.equal(isValidSouthAfricanId("8001015009088"), false);
  assert.equal(validateApplicationProfile({ idNumber: "8001015009088" }), "Enter a valid 13-digit south african id number or leave it blank if it is not required.");
});

test("validates optional contact fields without requiring ID or guardian details", () => {
  assert.equal(validateApplicationProfile({ firstName: "A", surname: "B", email: "not-an-email" }), "Enter a valid email address.");
  assert.equal(validateApplicationProfile({ firstName: "A", surname: "B", email: "a@example.org", phone: "+27 82 123 4567" }), null);
  assert.equal(validateApplicationProfile({ dob: "2026-02-31" }), "Enter a valid date of birth that is not in the future.");
  assert.equal(validateApplicationProfile({ overallAverage: "101" }), "Overall average must be a percentage from 0 to 100.");
});

test("Apply starts only after contact details and an ID document are saved", () => {
  const profile = { fullName: "Sam Mokoena", email: "sam@example.org", phone: "+27 82 123 4567" };
  assert.deepEqual(getApplyStartReadiness(profile, []), {
    ready: false,
    missing: ["uploaded ID document"],
  });
  assert.deepEqual(getApplyStartReadiness(profile, ["id"]), { ready: true, missing: [] });
  assert.equal(getApplyStartReadiness({ ...profile, email: "" }, ["id"]).ready, false);
});

test("Apply resolves the local demo URL and assigns its demo recipe", () => {
  assert.deepEqual(normalizeApplyTarget("/mock-funder", "http://localhost:3000"), {
    url: "http://localhost:3000/mock-funder",
    recipeId: "mock",
  });
  assert.deepEqual(normalizeApplyTarget("https://provider.example/apply", "http://localhost:3000"), {
    url: "https://provider.example/apply",
  });
  assert.equal(normalizeApplyTarget("javascript:alert(1)", "http://localhost:3000"), null);
});

test("Apply receives guardian and full-name fields from saved records", () => {
  const flat = flatten({
    firstName: "Sam",
    middleNames: "Lee",
    surname: "Mokoena",
    subject_Mathematics: "85",
    guardians: [{ fullName: "Pat Mokoena", relationship: "Parent", phone: "+27 82 123 4567" }],
  });
  assert.equal(flat.fullName, "Sam Lee Mokoena");
  assert.equal(flat.parent1Name, "Pat Mokoena");
  assert.equal(flat.parent1Relationship, "Parent");
  assert.equal(flat.parent1Phone, "+27 82 123 4567");
  assert.equal(flat.subject_Mathematics, "85");
});

test("next-of-kin details remain independent from guardian records", () => {
  const flat = flatten({
    kinName: "Emergency Contact",
    kinRelationship: "Aunt",
    kinPhone: "0821112222",
    guardians: [{ fullName: "Parent Name", relationship: "Parent", phone: "0823334444" }],
  });
  assert.equal(flat.kinName, "Emergency Contact");
  assert.equal(flat.kinPhone, "0821112222");
  assert.equal(flat.parent1Name, "Parent Name");
  assert.equal(flat.parent1Phone, "0823334444");
});

test("guardian same-address preference maps the applicant address for Apply", () => {
  const flat = flatten({
    street: "1 Main Road",
    suburb: "Central",
    city: "Cape Town",
    province: "Western Cape",
    country: "South Africa",
    guardians: [{ fullName: "Parent Name", sameAsApplicant: true }],
  });
  assert.equal(flat.guardian1_address, "1 Main Road, Central, Cape Town, Western Cape, South Africa");
  assert.equal(flat.parent1Address, "1 Main Road, Central, Cape Town, Western Cape, South Africa");
});

test("Apply does not reuse guardian details when the applicant says they do not apply", () => {
  const flat = flatten({
    firstName: "Sam",
    parent1Name: "Legacy parent",
    guardians: [{ fullName: "Saved parent", relationship: "Parent", phone: "0821234567" }],
    guardianNotApplicable: true,
  });
  assert.equal(flat.firstName, "Sam");
  assert.equal(flat.parent1Name, undefined);
  assert.equal(flat.guardian1_fullName, undefined);
});

test("profile updates preserve existing values unless the user explicitly clears them", () => {
  const existing = { email: "saved@example.org", province: "Gauteng", studyGoals: "Engineering" };
  assert.deepEqual(
    mergeApplicationProfile(existing, { email: "", province: "", studyGoals: "" }),
    existing,
  );
  assert.deepEqual(
    mergeApplicationProfile(existing, { email: "", province: "", studyGoals: "" }, new Set(["email"])),
    { email: "", province: "Gauteng", studyGoals: "Engineering" },
  );
});

test("guardian updates preserve unedited nested values and support deliberate removal", () => {
  const existing = { guardians: [{ fullName: "A Parent", relationship: "Parent", phone: "0821234567", idNumber: "8001015009087" }] };
  const preserved = mergeApplicationProfile(existing, { guardians: [{ fullName: "A Parent", relationship: "", phone: "0821234567", idNumber: "" }] });
  assert.equal(preserved.guardians?.[0].relationship, "Parent");
  assert.equal(preserved.guardians?.[0].idNumber, "8001015009087");
  const cleared = mergeApplicationProfile(
    existing,
    { guardians: [{ fullName: "A Parent", relationship: "", phone: "0821234567", idNumber: "" }] },
    new Set(["guardians.0.idNumber"]),
  );
  assert.equal(cleared.guardians?.[0].relationship, "Parent");
  assert.equal(cleared.guardians?.[0].idNumber, "");
  assert.deepEqual(
    mergeApplicationProfile(existing, { guardians: [] }, new Set(["guardians"])),
    { guardians: [] },
  );
});

test("profile completion does not penalize an inapplicable guardian section", () => {
  const withNoApplicableGuardian = getProfileCompletion(
    { guardianNotApplicable: true },
    {},
    {},
  );
  const withUnansweredGuardian = getProfileCompletion({}, {}, {});
  assert.equal(withNoApplicableGuardian.sections.find((section) => section.id === "guardians")?.complete, true);
  assert.equal(withUnansweredGuardian.sections.find((section) => section.id === "guardians")?.complete, false);
  assert.equal(
    getProfileCompletion({ kinName: "Emergency contact" }, {}, {}).sections.find((section) => section.id === "guardians")?.complete,
    false,
  );
});

test("profile completion does not require a sensitive ID number", () => {
  const completion = getProfileCompletion({
    firstName: "Sam",
    surname: "Mokoena",
    email: "sam@example.org",
    phone: "0821234567",
  }, {}, {});
  assert.equal(completion.sections.find((section) => section.id === "personal")?.complete, true);
});
