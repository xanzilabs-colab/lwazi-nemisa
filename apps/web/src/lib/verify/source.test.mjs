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

const {
  candidateOfficialLinks,
  isAuthenticationBoundary,
  isRegistrationBoundary,
  nextApplicationUrl,
  pageTitleFromHtml,
  requestedPageMatches,
  sanitizeTraceUrl,
} = await import("./source.ts");

test("page title prefers the specific opportunity heading over a generic brand heading", () => {
  const title = pageTitleFromHtml(`
    <html><head><title>Investec</title><meta property="og:title" content="Investec"></head>
    <body><h1>Investec</h1><h2>Investec High School Bursary</h2></body></html>
  `);
  assert.equal(title, "Investec High School Bursary");
});

test("a specific submitted URL cannot silently become an unrelated homepage", () => {
  const requested = "https://www.zabursaries.co.za/government-bursaries-south-africa/bergrivier-municipality-bursary/";
  assert.equal(requestedPageMatches(requested, "https://www.zabursaries.co.za/", "Bursaries South Africa", "Standard Bank Bursary"), false);
  assert.equal(requestedPageMatches(
    requested,
    requested,
    "Bergrivier Municipality Bursary South Africa 2027",
    "The Bergrivier Municipality is inviting students to apply for its bursary.",
  ), true);
});

test("a concatenated path slug matches its spaced page title without accepting unrelated content", () => {
  const requested = "https://studytrust.org.za/standardbank/";
  assert.equal(requestedPageMatches(
    requested,
    requested,
    "Standard Bank Bursary",
    "Standard Bank bursary applications close on 30 September.",
  ), true);
  assert.equal(requestedPageMatches(
    requested,
    requested,
    "StudyTrust",
    "StudyTrust supports education and student development.",
  ), false);
});

test("official link discovery keeps only relevant links on verified funder domains", () => {
  const links = [
    "https://www.bergmun.org.za/bursaries/bergrivier-application.pdf",
    "https://bergmun.org.za/assets/logo.png",
    "https://attacker.example/bursary/application.pdf",
    "https://bergmun.org.za/opportunities/bursaries/",
  ];
  assert.deepEqual(candidateOfficialLinks([{
    url: "https://zabursaries.co.za/bergrivier-municipality-bursary/",
    title: "Bergrivier Municipality Bursary",
    text: "",
    applicationLinks: [],
    links,
    retrievedAt: "2026-01-01T00:00:00.000Z",
    contentHash: "hash",
  }], { domains: ["bergmun.org.za"] }), [
    "https://www.bergmun.org.za/bursaries/bergrivier-application.pdf",
    "https://bergmun.org.za/opportunities/bursaries/",
  ]);
});

test("application tracing follows labelled apply links, avoids visited pages, and ignores careers navigation", () => {
  const page = {
    url: "https://studytrust.org.za/standardbank/",
    title: "Standard Bank Group Bursary",
    text: "",
    applicationLinks: ["https://studytrust.org.za/careers/"],
    applicationTargets: [
      { url: "https://portal.example/continue?source=listing", label: "Apply now" },
      { url: "https://studytrust.org.za/careers/", label: "Careers" },
    ],
    links: [],
    retrievedAt: "2026-01-01T00:00:00.000Z",
    contentHash: "hash",
  };
  assert.equal(nextApplicationUrl(page, new Set()), "https://portal.example/continue?source=listing");
  assert.equal(nextApplicationUrl(page, new Set(["https://portal.example/continue?source=listing"])), null);
});

test("source tracing prefers the organisation link over unrelated apply links on a listing site", () => {
  const page = {
    url: "https://zabursaries.co.za/accounting/deloitte-bursary/",
    title: "Deloitte Bursary South Africa 2025",
    text: "",
    applicationLinks: [
      "https://zabursaries.co.za/apply-for-student-loans/",
      "https://joindeloitte.co.za/",
    ],
    applicationTargets: [
      { url: "https://zabursaries.co.za/apply-for-student-loans/", label: "APPLY FOR STUDENT LOAN" },
      { url: "https://joindeloitte.co.za/", label: "Deloitte Bursary Application 2025" },
    ],
    links: [],
    retrievedAt: "2026-01-01T00:00:00.000Z",
    contentHash: "hash",
  };
  assert.equal(nextApplicationUrl(page, new Set()), "https://joindeloitte.co.za/");
});

test("source trails stop at registration and do not expose OAuth state in recorded URLs", () => {
  assert.equal(isRegistrationBoundary({
    url: "https://joindeloitte.co.za/account/register",
  }), true);
  assert.equal(isAuthenticationBoundary(
    "https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize?state=secret",
  ), true);
  assert.equal(
    sanitizeTraceUrl("https://login.microsoftonline.com/authorize?client_id=app&state=secret&nonce=private"),
    "https://login.microsoftonline.com/authorize?client_id=app",
  );
});
