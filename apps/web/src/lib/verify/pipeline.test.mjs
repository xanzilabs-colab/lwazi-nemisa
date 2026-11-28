import assert from "node:assert/strict";
import path from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !path.extname(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        return nextResolve(specifier, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { buildExtractionInput, compareDirectOfficialPage, selectApplicationDestination } = await import("./pipeline.ts");
const { hasLookalikeDomain } = await import("./checks.ts");
const { FUNDERS } = await import("./registry.ts");
const { decide } = await import("./verdict.ts");

test("registered organizer application domains are not flagged as lookalikes", () => {
  const deloitte = FUNDERS.find((item) => item.id === "deloitte");
  assert.ok(deloitte);
  assert.equal(hasLookalikeDomain(["deloitte.com", "joindeloitte.co.za"], deloitte), false);
  assert.equal(hasLookalikeDomain(["deloitte.com", "deloitt3.co.za"], deloitte), true);
});

test("URL submissions include retrieved page text and application links in extraction", () => {
  const content = buildExtractionInput("https://example.org/opportunity", [{
    url: "https://example.org/opportunity",
    title: "Study award",
    text: "Applications close 30 June. Applicants must be South African students.",
    applicationLinks: ["https://example.org/apply"],
    links: ["https://example.org/apply"],
    retrievedAt: "2026-01-01T00:00:00.000Z",
    contentHash: "hash",
  }]);
  assert.match(content, /USER SUBMISSION:\nhttps:\/\/example\.org\/opportunity/);
  assert.match(content, /SOURCE PAGE TITLE:\s*Study award/);
  assert.match(content, /Applications close 30 June/);
  assert.match(content, /https:\/\/example\.org\/apply/);
});

test("combined verification extraction remains within the model input limit", () => {
  const content = buildExtractionInput("opportunity", [{
    url: "https://example.org/",
    title: "",
    text: "x".repeat(15000),
    applicationLinks: [],
    links: [],
    retrievedAt: "2026-01-01T00:00:00.000Z",
    contentHash: "hash",
  }]);
  assert.equal(content.length, 12000);
});

test("official-page fallback confirms a specific opportunity without mistaking instructions for an application destination", () => {
  const extracted = {
    org: "Investec",
    title: "Investec High School Bursary",
    kind: "Bursary",
    requirements: [],
    closing: "30 September",
  };
  const funder = { domains: ["studytrust.org.za"] };
  const page = {
    url: "https://studytrust.org.za/investec-high-school-bursary/",
    title: "Investec High School Bursary",
    text: "Investec High School Bursary. Applications close 30 September. Selection criteria apply.",
    applicationLinks: ["https://studytrust.org.za/bursary-applications/"],
  };
  assert.deepEqual(compareDirectOfficialPage(extracted, funder, page), {
    found: true,
    title: "Investec High School Bursary",
    closing: "30 September",
    feeRequired: null,
    venue: "",
    requirements: [],
    summary: "Investec High School Bursary",
    applyUrl: "",
    mismatches: [],
  });

  assert.equal(compareDirectOfficialPage(extracted, funder, {
    ...page,
    text: "Investec careers and opportunities.",
    applicationLinks: ["https://unverified.example/apply"],
  }).found, false);
});

test("application destination selection prefers a direct action over a generic page", () => {
  const funder = { domains: ["studytrust.org.za"] };
  const opportunityPage = {
    url: "https://studytrust.org.za/amazon-recruitment-bursaries/",
    title: "Amazon Recruitment Bursary",
    text: "",
    applicationLinks: ["https://studytrust.org.za/bursary-applications/"],
    applicationTargets: [{
      url: "https://studytrust.org.za/bursary-applications/",
      label: "Bursary Applications",
    }],
  };
  const applicationPage = {
    url: "https://studytrust.org.za/bursary-applications/",
    title: "Bursary Applications",
    text: "",
    applicationLinks: ["https://studytrust.org.za/apply/amazon-recruitment-bursary/"],
    applicationTargets: [{
      url: "https://studytrust.org.za/apply/amazon-recruitment-bursary/",
      label: "Apply online",
    }],
  };

  assert.equal(
    selectApplicationDestination(opportunityPage, [], "https://studytrust.org.za/bursary-applications/"),
    "",
  );
  assert.equal(selectApplicationDestination({
    ...opportunityPage,
    applicationTargets: [{
      url: "https://studytrust.org.za/bursary-applications/",
      label: "Apply online",
    }],
  }), "");
  assert.equal(
    selectApplicationDestination(opportunityPage, [applicationPage], "https://studytrust.org.za/bursary-applications/"),
    "https://studytrust.org.za/apply/amazon-recruitment-bursary/",
  );
  assert.equal(compareDirectOfficialPage(
    {
      org: "Amazon",
      title: "Amazon Recruitment Bursary",
      kind: "Bursary",
      requirements: [],
      closing: "11 November 2026",
    },
    funder,
    {
      ...opportunityPage,
      title: "Amazon Recruitment Bursary",
      text: "Amazon Recruitment Bursary. Applications close 11 November 2026.",
      applicationTargets: [{
        url: "https://studytrust.org.za/apply/amazon-recruitment-bursary/",
        label: "Apply online",
      }],
    },
  ).applyUrl, "https://studytrust.org.za/apply/amazon-recruitment-bursary/");
});

test("unverified verdict says the specific opportunity was not confirmed", () => {
  const result = decide([], { feeMentioned: false }, null);
  assert.equal(result.level, "unverified");
  assert.equal(
    result.reason,
    "We could not confirm this specific opportunity on an official organiser page. That does not prove it is fake; check directly with the funder.",
  );
});
