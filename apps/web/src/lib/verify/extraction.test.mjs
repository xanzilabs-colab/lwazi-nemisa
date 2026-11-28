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

const { extractWithStatus } = await import("./compare.ts");
const { buildExtractionInput } = await import("./pipeline.ts");
const { hasSpecificOpportunityEvidence } = await import("./evidence.ts");

test("local fallback uses the opportunity title and ignores unrelated site text and amounts", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://studytrust.org.za/investec-high-school-bursary/", [{
      url: "https://studytrust.org.za/investec-high-school-bursary/",
      title: "Investec High School Bursary",
      text: "Investec supports learners in Grades 10 to 12. Selection criteria include academic results. Applications open on 1 June and close on 30 September 2026. Registration fees and tuition fees are covered by the bursary. A separate Standard Bank article mentions R1 billion in bursary funding.",
      applicationLinks: ["https://studytrust.org.za/bursary-applications/"],
      links: ["https://studytrust.org.za/bursary-applications/"],
      retrievedAt: "2026-11-28T00:00:00.000Z",
      contentHash: "fixture",
    }]));
    assert.equal(extracted.extracted.org, "Investec");
    assert.equal(extracted.extracted.title, "Investec High School Bursary");
    assert.equal(extracted.extracted.kind, "Bursary");
    assert.equal(extracted.extracted.feeMentioned, false);
    assert.equal(extracted.extracted.feeAmount, "");
    assert.equal(extracted.extracted.closing, "30 September 2026");
    assert.equal(extracted.extracted.summary.startsWith("Investec High School Bursary"), true);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("local fallback extracts a closing date following a long question heading", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://example.org/bergrivier-bursary/", [{
      url: "https://example.org/bergrivier-bursary/",
      title: "Bergrivier Municipality Bursary South Africa 2027",
      text: "WHEN IS THE CLOSING DATE FOR THE BERGRIVIER MUNICIPALITY BURSARY? 4 September 2026 (at 15:00).",
      applicationLinks: [],
      links: [],
      retrievedAt: "2026-11-28T00:00:00.000Z",
      contentHash: "fixture",
    }]));
    assert.equal(extracted.extracted.closing, "4 September 2026");
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("local fallback chooses the end date of an application-season range", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://studytrust.org.za/standardbank/", [{
      url: "https://studytrust.org.za/standardbank/",
      title: "Standard Bank Group Bursary",
      text: "Closing Date Application Season: 1 June to 30 September.",
      applicationLinks: [],
      links: [],
      retrievedAt: "2026-11-28T00:00:00.000Z",
      contentHash: "fixture",
    }]));
    assert.equal(extracted.extracted.closing, "30 September");
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("a failed URL retrieval does not turn wrapper labels into opportunity facts or call Gemini", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "must-not-be-used";
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Gemini must not be called without retrieved page content");
  };
  try {
    const result = await extractWithStatus(buildExtractionInput("https://studytrust.org.za/standardbank/", []));
    assert.equal(result.usedFallback, true);
    assert.equal(result.failureReason, "No source page content was available");
    assert.equal(result.extracted.title, "");
    assert.equal(result.extracted.org, "");
    assert.equal(result.extracted.kind, "Other");
    assert.equal(result.extracted.summary, "");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("the StudyTrust Standard Bank page slug extracts the listing instead of page metadata", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://studytrust.org.za/standardbank/", [{
      url: "https://studytrust.org.za/standardbank/",
      title: "Standard Bank Group Bursary",
      text: "The Standard Bank Group Bursary Programme supports undergraduate and postgraduate studies.\nMinimum selection criteria:\nApplicants must have achieved at least 65%.\nApplicants must be registered for full-time undergraduate studies.\nApplication Procedure:\nApplications close on 30 September. Applicants do not pay an application fee.",
      applicationLinks: ["https://studytrust.org.za/bursary-applications/"],
      links: ["https://studytrust.org.za/bursary-applications/"],
      retrievedAt: "2026-11-28T00:00:00.000Z",
      contentHash: "fixture",
    }]));
    assert.equal(extracted.extracted.org, "Standard Bank Group");
    assert.equal(extracted.extracted.title, "Standard Bank Group Bursary");
    assert.equal(extracted.extracted.kind, "Bursary");
    assert.equal(extracted.extracted.closing, "30 September");
    assert.equal(extracted.extracted.feeMentioned, false);
    assert.deepEqual(extracted.extracted.requirements, [
      "Applicants must have achieved at least 65%.",
      "Applicants must be registered for full-time undergraduate studies.",
    ]);
    assert.deepEqual(extracted.extracted.urls, [
      "https://studytrust.org.za/standardbank/",
      "https://studytrust.org.za/bursary-applications/",
    ]);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("local fallback extracts KPMG eligibility criteria instead of FAQ headings", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://www.zabursaries.co.za/accounting-bursaries-south-africa/kpmg-bursary/", [{
      url: "https://www.zabursaries.co.za/accounting-bursaries-south-africa/kpmg-bursary/",
      title: "KPMG Bursary South Africa 2027",
      text: [
        "WHAT ARE THE ELIGIBILITY CRITERIA FOR THE KPMG BURSARY?",
        "HOW CAN I APPLY FOR THE KPMG BURSARY?",
        "WHAT DOCUMENTS MUST I SUBMIT FOR THE KPMG BURSARY?",
        "Applicants must satisfy the following minimum entry criteria before applying:",
        "You must be a South African citizen.",
        "You must have completed Matric.",
        "You must be studying full-time towards a SAICA accredited Chartered Accounting qualification.",
        "You must be studying at a SAICA-accredited university.",
        "You must have a strong academic record.",
      ].join("\n"),
      applicationLinks: [],
      links: [],
      retrievedAt: "2026-11-28T00:00:00.000Z",
      contentHash: "fixture",
    }]));
    assert.deepEqual(extracted.extracted.requirements, [
      "You must be a South African citizen.",
      "You must have completed Matric.",
      "You must be studying full-time towards a SAICA accredited Chartered Accounting qualification.",
      "You must be studying at a SAICA-accredited university.",
      "You must have a strong academic record.",
    ]);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("specific opportunity dates and requirements are not replaced by generic linked-page guidance", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({
      org: "Amazon Recruitment",
      title: "Amazon Recruitment Bursary (Software Development Engineer) Programme",
      urls: [],
      emails: [],
      phones: [],
      feeMentioned: false,
      feeAmount: "",
      closing: "30 September",
      venue: "",
      kind: "Bursary",
      requirements: ["Most bursary and scholarship applications close on 30 September."],
      summary: "General StudyTrust application information.",
      location: "",
      studyCountries: [],
    }) }] } }],
  }), { status: 200 });
  try {
    const extracted = await extractWithStatus(buildExtractionInput("https://studytrust.org.za/amazon-recruitment-bursaries/", [
      {
        url: "https://studytrust.org.za/amazon-recruitment-bursaries/",
        title: "Amazon Recruitment Bursary (Software Development Engineer) Programme",
        text: "Applications open on 01 June to 11 November 2026.\nSelection criteria:\nApplicants must be enrolled in an undergraduate Computer Science degree.",
        applicationLinks: ["https://studytrust.org.za/bursary-applications/"],
        links: ["https://studytrust.org.za/bursary-applications/"],
        retrievedAt: "2026-11-28T00:00:00.000Z",
        contentHash: "listing",
      },
      {
        url: "https://studytrust.org.za/bursary-applications/",
        title: "StudyTrust Online Bursary Applications",
        text: "Most bursary and scholarship applications close on 30 September, though a few have different deadlines. Check the individual bursary pages for details.",
        applicationLinks: [],
        links: [],
        retrievedAt: "2026-11-28T00:00:00.000Z",
        contentHash: "generic",
      },
    ]));
    assert.equal(extracted.usedFallback, false);
    assert.equal(extracted.extracted.closing, "11 November 2026");
    assert.deepEqual(extracted.extracted.requirements, [
      "Applicants must be enrolled in an undergraduate Computer Science degree.",
    ]);
    assert.match(extracted.extracted.sourceText, /11 November 2026/);
    assert.doesNotMatch(extracted.extracted.sourceText, /Most bursary and scholarship applications close on 30 September/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("official opportunity evidence accepts an entity-led bursary title with specific details", () => {
  const extracted = {
    org: "Bergrivier Municipality",
    title: "Bergrivier Municipality Bursary South Africa 2027",
    urls: [],
    emails: [],
    phones: [],
    feeMentioned: false,
    feeAmount: "",
    closing: "4 September 2026",
    venue: "",
    kind: "Bursary",
    requirements: [],
    summary: "",
    location: "",
    studyCountries: [],
    sourceText: "",
  };
  assert.equal(
    hasSpecificOpportunityEvidence(extracted, "Bergrivier Municipality Bursary. Eligibility criteria and closing date: 4 September 2026."),
    true,
  );
});
