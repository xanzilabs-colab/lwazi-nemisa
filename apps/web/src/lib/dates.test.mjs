import assert from "node:assert/strict";
import test from "node:test";
import { timeGreeting } from "./dates.ts";

test("time greeting follows South African local time", () => {
  assert.equal(timeGreeting(new Date("2026-11-29T00:00:00Z")), "Good morning");
  assert.equal(timeGreeting(new Date("2026-11-29T09:59:00Z")), "Good morning");
  assert.equal(timeGreeting(new Date("2026-11-29T10:00:00Z")), "Good afternoon");
  assert.equal(timeGreeting(new Date("2026-11-29T16:00:00Z")), "Good evening");
});
