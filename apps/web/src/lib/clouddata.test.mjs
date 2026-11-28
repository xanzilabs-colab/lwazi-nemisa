import assert from "node:assert/strict";
import test from "node:test";
import { combineAppData, shouldMergeLocalData } from "./cloudData.ts";

test("guest data can be imported, but another account's cache cannot", () => {
  assert.equal(shouldMergeLocalData(null, "user-a"), true);
  assert.equal(shouldMergeLocalData("user-a", "user-a"), true);
  assert.equal(shouldMergeLocalData("user-a", "user-b"), false);
});

test("local guest records merge with cloud records without replacing cloud-only entries", () => {
  const merged = combineAppData(
    {
      profile: { marks: { Mathematics: 85 } },
      checklists: [{ id: "local", title: "Local", kind: "study", organization: "Local", deadline: null, items: [], createdAt: "2026-01-01" }],
      checkHistory: [],
    },
    {
      profile: { marks: { English: 90 } },
      checklists: [{ id: "cloud", title: "Cloud", kind: "study", organization: "Cloud", deadline: null, items: [], createdAt: "2026-01-02" }],
      checkHistory: [],
    },
  );
  assert.deepEqual(merged.profile.marks, { English: 90, Mathematics: 85 });
  assert.deepEqual(merged.checklists.map((item) => item.id).sort(), ["cloud", "local"]);
});
