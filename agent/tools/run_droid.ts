import { defineTool } from "eve/tools";

import { droidInput, openDroidPr } from "../lib/droid";

export default defineTool({
  description:
    "Run a Factory Droid for a claimed Board task: add-competitor adds an entry to competitors.json, add-chain adds " +
    "or edits a rule in chains.json. The Droid works on a fresh clone in its own Vercel Sandbox, the repo checks " +
    "(typecheck and check:chains) run on its change, and a pull request is opened. Returns the PR link, the files " +
    "changed and the check output. Takes a few minutes.",
  inputSchema: droidInput,
  async execute(input, ctx) {
    // Each update replaces the last one with the same id, so the web app shows live progress.
    return openDroidPr(input, (p) => ctx.emitData("droid", p, { id: p.runId }));
  },
});
