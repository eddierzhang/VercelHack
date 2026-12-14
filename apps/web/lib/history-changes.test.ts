import assert from "node:assert/strict";
import { test } from "node:test";
import { profileChanges } from "./history-changes.ts";

const base = { name: "Notewell", mrr: 180000, monthlyGrowth: 0.08, monthlyChurn: 0.02, grossMargin: 0.7, inferenceShare: 0.2, netBurn: 310000, cash: 4200000 };

test("the same numbers give no differences", () => {
  assert.deepEqual(profileChanges(base, { ...base }), []);
});

test("each number that differs is named with its before and after", () => {
  assert.deepEqual(profileChanges(base, { ...base, netBurn: 120000, monthlyGrowth: 0.12 }), [
    "net burn $310k a month → $120k a month",
    "monthly growth 8% → 12%",
  ]);
});
