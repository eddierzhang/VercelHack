import assert from "node:assert/strict";
import { test } from "node:test";

import { inventPage, raisePrices, simulateSchema } from "./simulate.ts";

test("raising prices undoes a cut on every non-zero dollar amount", () => {
  const today = "Free: $0 per seat. Pro: $14 per seat. Team: $1,400 a year. Add-on: $7.50.";
  const { text, changed } = raisePrices(today, 0.3);
  assert.equal(changed, 3);
  assert.equal(text, "Free: $0 per seat. Pro: $20 per seat. Team: $2000 a year. Add-on: $10.71.");
  assert.equal(raisePrices("Contact sales for pricing.", 0.3).changed, 0);
});

test("a staged change is sample data unless it is said to have happened", () => {
  const otter = { name: "Otter.ai", pricingUrl: "https://otter.ai/pricing" };
  const base = { competitorId: "otter", mode: "invented", type: "price" };
  assert.equal(simulateSchema.parse(base).happened, false);
  const real = inventPage(otter, simulateSchema.parse({ ...base, happened: true }), "2026-12-13");
  assert.match(real.currentText, /ENTERED BY HAND/);
  assert.doesNotMatch(real.currentText, /SIMULATED/);
});

test("an invented page differs only by the staged change and says it is simulated", () => {
  const otter = { name: "Otter.ai", pricingUrl: "https://otter.ai/pricing" };
  const price = inventPage(otter, simulateSchema.parse({ competitorId: "otter", mode: "invented", type: "price", cut: 0.3 }), "2026-12-13");
  assert.equal(price.kind, "pricing");
  assert.match(price.previousText, /Pro: \$20 per seat/);
  assert.match(price.currentText, /Pro: \$14 per seat/);
  assert.match(price.currentText, /SIMULATED/);

  const launch = inventPage(otter, simulateSchema.parse({ competitorId: "otter", mode: "invented", type: "launch", feature: "Live translation" }), "2026-12-13");
  assert.equal(launch.kind, "changelog");
  assert.match(launch.currentText, /2026-12-13: Launched: Live translation/);
  assert.doesNotMatch(launch.previousText, /Live translation/);

  const funding = inventPage(otter, simulateSchema.parse({ competitorId: "otter", mode: "invented", type: "funding", amountMillions: 80 }), "2026-12-13");
  assert.equal(funding.kind, "news");
  assert.match(funding.currentText, /raises a \$80M funding round/);
});

test("a change described in plain words becomes a simulated news item", () => {
  const sim = simulateSchema.parse({ competitorId: "otter", mode: "invented", type: "described", description: "They made the Pro plan free\n for small teams." });
  const page = inventPage({ name: "Otter.ai", pricingUrl: "https://otter.ai/pricing" }, sim, "2026-12-13");
  assert.equal(page.kind, "news");
  assert.match(page.currentText, /2026-12-13: Otter\.ai: They made the Pro plan free for small teams\./);
  assert.match(page.currentText, /SIMULATED/);
  assert.doesNotMatch(page.previousText, /Pro plan/);
});
