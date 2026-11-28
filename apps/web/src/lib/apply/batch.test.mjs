import assert from "node:assert/strict";
import test from "node:test";
import { MAX_APPLY_BATCH, toggleBatchSelection } from "./batch.ts";

test("batch selection allows removing entries and caps a batch at five", () => {
  let selectedIds = [];
  for (let index = 0; index < MAX_APPLY_BATCH; index++) {
    const result = toggleBatchSelection(selectedIds, `listing-${index}`);
    assert.equal(result.limitReached, false);
    selectedIds = result.selectedIds;
  }

  const overLimit = toggleBatchSelection(selectedIds, "listing-5");
  assert.equal(overLimit.limitReached, true);
  assert.deepEqual(overLimit.selectedIds, selectedIds);

  const removed = toggleBatchSelection(selectedIds, "listing-2");
  assert.equal(removed.limitReached, false);
  assert.deepEqual(removed.selectedIds, ["listing-0", "listing-1", "listing-3", "listing-4"]);
});
