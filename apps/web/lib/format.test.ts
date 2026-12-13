import assert from "node:assert/strict";
import { test } from "node:test";

import * as f from "./format.ts";

test("months", () => {
  assert.equal(f.months(13.5), "13.5 months");
  assert.equal(f.months(12), "12 months");
  assert.equal(f.months(1), "1 month");
  assert.equal(f.monthsRange(12.3, [11.9, 12.6]), "12.3 months (11.9 to 12.6)");
  assert.equal(f.monthsRange(12.3, [12.3, 12.3]), "12.3 months");
  assert.equal(f.monthsChange(-1.2), "down 1.2 months");
  assert.equal(f.monthsChange(0.6), "up 0.6 months");
  assert.equal(f.monthsChange(0), "no change");
  assert.equal(f.monthsSigned(-1.2), "−1.2 mo");
});

test("money", () => {
  assert.equal(f.usd(4_200_000), "$4.2M");
  assert.equal(f.usd(310_000), "$310k");
  assert.equal(f.usd(2_976_669), "$2.98M");
  assert.equal(f.usd(950), "$950");
  assert.equal(f.usd(0), "$0");
});

test("rates are written in points", () => {
  assert.equal(f.pct(0.065), "6.5%");
  assert.equal(f.points(-0.015), "down 1.5 points");
  assert.equal(f.points(0.01), "up 1 point");
  assert.equal(f.rateChange(0.08, 0.065), "8% to 6.5%, down 1.5 points");
  assert.equal(f.rateChange(0.08, 0.08), "8%, no change");
});

test("dates and durations", () => {
  assert.equal(f.date("2026-12-13"), "Dec 13, 2026");
  assert.equal(f.breakeven(29), "in month 29");
  assert.equal(f.breakeven(null), "not within 36 months");
  assert.equal(f.elapsed(65_000), "1m 05s");
});

test("assumptions read as what they measure", () => {
  assert.equal(f.assumptionValue("matchShare", 0.5), "50%");
  assert.equal(f.assumptionValue("growthHit", -0.02), "2 points lower");
  assert.equal(f.assumptionValue("months", 6), "6 months");
  assert.equal(f.label("growthPerTenPctCut"), "Growth per ten pct cut");
});
