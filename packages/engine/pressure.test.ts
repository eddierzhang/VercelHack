import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { estimatedLifetime } from "./pressure.ts";
import { profileSchema } from "./schemas.ts";

const profile = profileSchema.parse(JSON.parse(readFileSync(new URL("../../agent/sandbox/workspace/profile.json", import.meta.url), "utf8")));

test("stronger competitors shorten the estimated lifetime, and none leaves the baseline", () => {
  const none = estimatedLifetime(profile, []);
  assert.equal(none.runway, none.baseline);
  assert.equal(none.delta, 0);
  const weak = estimatedLifetime(profile, ["low", "low", "low"]);
  const strong = estimatedLifetime(profile, ["high", "high", "high"]);
  assert.ok(weak.runway <= none.runway);
  assert.ok(strong.runway < weak.runway, `${strong.runway} should be below ${weak.runway}`);
  // The drag never exceeds the growth there is to lose.
  assert.ok(estimatedLifetime(profile, Array(20).fill("high")).drag <= profile.monthlyGrowth);
});
