// Parity with runway.py. Regenerate the fixtures with `npm run check:chains`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { baselineOf, evaluate, pyRound, runItem, type Item } from "./engine.ts";
import { briefSchema, chainsFileSchema, profileSchema, resultSchema } from "./schemas.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const workspace = "../../agent/sandbox/workspace/";
const profile = profileSchema.parse(read(`${workspace}profile.json`));
const { chains } = chainsFileSchema.parse(read(`${workspace}chains.json`));
const fixtures = read("./fixtures/chains.json") as { baseline: unknown; cases: { item: Item; result: unknown }[] };

test("baseline matches runway.py", () => {
  assert.deepEqual(baselineOf(profile), fixtures.baseline);
});

test("every chain is covered by a fixture", () => {
  const covered = new Set(fixtures.cases.map((c) => c.item.trigger));
  for (const chain of chains) assert.ok(covered.has(chain.trigger), `no fixture for ${chain.trigger}`);
});

for (const { item, result } of fixtures.cases) {
  test(`matches runway.py: ${item.id}`, () => {
    const expected = resultSchema.parse(result);
    assert.deepEqual(resultSchema.parse(runItem(profile, chains, item)), expected);
  });
}

test("expressions", () => {
  assert.equal(evaluate("-cut * matchShare", { cut: 0.3, matchShare: 0.5 }), -0.15);
  assert.equal(evaluate("1 - (1 - 0.62 - 0.112) / (1 + -0.056) - 0.62", {}), 1 - (1 - 0.62 - 0.112) / (1 + -0.056) - 0.62);
  assert.equal(evaluate("-2 ** 2", {}), -4);
  assert.equal(evaluate("max(1, abs(-3), min(9, 4))", {}), 4);
  assert.throws(() => evaluate("cut + nope", { cut: 1 }), /unknown name/);
  assert.throws(() => evaluate("process.exit()", {}), /unsupported/);
});

test("rounding follows Python", () => {
  assert.equal(pyRound(0.25, 1), 0.2);
  assert.equal(pyRound(0.35, 1), 0.3); // 0.35 is stored just below the tie
  assert.equal(pyRound(2.5), 2);
  assert.equal(pyRound(3.5), 4);
});

test("the sample run parses as a brief", () => {
  briefSchema.parse(read("../../apps/web/data/sample-brief.json"));
});

test("two changes compound in one projection instead of being judged one at a time", async () => {
  const { readFileSync } = await import("node:fs");
  const { runCombined, runItem } = await import("./engine.ts");
  const root = new URL("../../agent/sandbox/workspace/", import.meta.url);
  const profile = JSON.parse(readFileSync(new URL("profile.json", root), "utf8"));
  const { chains } = JSON.parse(readFileSync(new URL("chains.json", root), "utf8"));
  const a = { id: "a", trigger: "price_cut", params: { cut: 0.3 } };
  const b = { id: "b", trigger: "price_cut", params: { cut: 0.3 } };
  const alone = runItem(profile, chains, a);
  const both = runCombined(profile, chains, [a, b]);
  assert.ok(alone.runwayDelta < 0);
  assert.equal(both.runwayBefore, alone.runwayBefore);
  // Worse than either change alone, and one change combined is just that change.
  assert.ok(both.runwayAfter < alone.runwayAfter, `${both.runwayAfter} should be below ${alone.runwayAfter}`);
  assert.equal(runCombined(profile, chains, [a]).runwayAfter, alone.runwayAfter);
});

test("three identical changes together cost about three times one, not the same as one", async () => {
  const { readFileSync } = await import("node:fs");
  const { runCombined, runItem } = await import("./engine.ts");
  const root = new URL("../../agent/sandbox/workspace/", import.meta.url);
  const profile = profileSchema.parse(JSON.parse(readFileSync(new URL("profile.json", root), "utf8")));
  const { chains } = chainsFileSchema.parse(JSON.parse(readFileSync(new URL("chains.json", root), "utf8")));
  const items = ["a", "b", "c"].map((id) => ({ id, trigger: "feature_launch", params: {} }));
  const one = runItem(profile, chains, items[0]!).runwayDelta;
  const three = runCombined(profile, chains, items).runwayDelta;
  assert.ok(one < 0);
  assert.ok(three <= one * 2.5, `three together (${three}) should be close to or beyond three times one (${one})`);
});
