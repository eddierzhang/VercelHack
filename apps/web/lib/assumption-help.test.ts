import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assumptionHelp } from "./assumption-help.ts";

test("every assumption in the chain library has plain-language help", () => {
  const file = JSON.parse(readFileSync(new URL("../../../agent/sandbox/workspace/chains.json", import.meta.url), "utf8"));
  for (const chain of file.chains) {
    for (const a of chain.assumptions ?? []) {
      assert.ok(assumptionHelp(chain.trigger, a.name), `${chain.trigger}.${a.name} has no help text`);
    }
  }
});
