import assert from "node:assert/strict";
import { test } from "node:test";

import { formValue, parseCompany } from "./company-input.ts";

const typed: Record<string, string> = {
  name: " Acme AI ",
  mrr: "$250,000",
  cash: "3000000",
  netBurn: "180000",
  monthlyGrowth: "7.5",
  monthlyChurn: "1.5%",
  grossMargin: "70",
  inferenceShare: "20",
  opexGrowth: "1",
};
const from = (values: Record<string, string>) => (name: string) => values[name] ?? "";

test("typed numbers become a profile, with percentages stored as fractions", () => {
  const result = parseCompany(from(typed));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.profile, {
    name: "Acme AI",
    sample: false,
    mrr: 250000,
    cash: 3000000,
    netBurn: 180000,
    monthlyGrowth: 0.075,
    monthlyChurn: 0.015,
    grossMargin: 0.7,
    inferenceShare: 0.2,
    opexGrowth: 0.01,
  });
  assert.equal(formValue(result.profile, "monthlyGrowth", "pct"), "7.5");
  assert.equal(formValue(result.profile, "mrr", "usd"), "250000");
});

test("a missing, non-numeric or out-of-range value is named in plain words", () => {
  const bad = (change: Record<string, string>) => {
    const result = parseCompany(from({ ...typed, ...change }));
    return result.ok ? "" : result.error;
  };
  assert.match(bad({ name: "  " }), /name/);
  assert.match(bad({ mrr: "" }), /Monthly recurring revenue needs a number/);
  assert.match(bad({ cash: "lots" }), /Cash in the bank needs a number/);
  assert.match(bad({ cash: "0" }), /above zero/);
  assert.match(bad({ grossMargin: "140" }), /between 0 and 100/);
});

test("a profitable company can enter a negative burn", () => {
  const result = parseCompany(from({ ...typed, netBurn: "-20000" }));
  assert.equal(result.ok && result.profile.netBurn, -20000);
});
