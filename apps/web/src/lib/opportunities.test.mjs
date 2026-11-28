import assert from "node:assert/strict";
import test from "node:test";
import { demoListings, normalizeListingId, normalizeListingIds, normalizeListingProgress } from "./opportunities.ts";

test("migrates legacy saved listing IDs and keeps the furthest progress", () => {
  assert.equal(normalizeListingId("s0"), "demo-nsfas");
  assert.equal(normalizeListingId("demo-sasol-study"), "demo-sasol-study");
  assert.deepEqual(
    normalizeListingIds(["s0", "s2", "s3", "s4", "s5", "s6", "s8", "s9", "w0", "w1", "w2", "w3"]),
    [
      "demo-nsfas",
      "demo-funza",
      "demo-eskom",
      "demo-standard-bank",
      "demo-absa",
      "demo-telkom",
      "demo-mtn",
      "demo-sasol-study",
      "demo-sasol-work",
      "demo-transnet",
      "demo-capitec",
      "demo-shoprite",
    ],
  );
  assert.deepEqual(normalizeListingIds(["s0", "demo-nsfas"]), ["demo-nsfas"]);
  assert.deepEqual(
    normalizeListingProgress({ s0: 2, "demo-nsfas": 3, w0: 1 }),
    { "demo-nsfas": 3, "demo-sasol-work": 1 },
  );
});

test("keeps the Discovery catalog counts and order from the HTML source", () => {
  assert.deepEqual(
    demoListings.filter((listing) => listing.kind === "Bursary").map((listing) => listing.id),
    ["demo-nsfas", "demo-funza", "demo-eskom", "demo-standard-bank", "demo-absa", "demo-telkom", "demo-mtn", "demo-sasol-study"],
  );
  assert.deepEqual(
    demoListings.filter((listing) => listing.kind === "Learnership").map((listing) => listing.id),
    ["demo-sasol-work", "demo-transnet", "demo-capitec", "demo-shoprite", "demo-discovery", "demo-anglo"],
  );
});
