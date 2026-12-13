import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";

import { droidInput, openDroidPr } from "../lib/droid";

// The Droid dashboard on the public site starts Droids through this tool. It is off
// unless DROID_FROM_WEB=on, and every call needs the visitor's approval click.
export default defineTool({
  description:
    "Start a Factory Droid from the Droid dashboard on the website (not from a Board task). Same work as run_droid: " +
    "fresh clone in a Vercel Sandbox, checks, pull request. Use only for messages from the Droid dashboard.",
  inputSchema: droidInput,
  approval: {
    request: always(),
    prompt: ({ input }) => `Run the ${input.droid} Droid and open a pull request: "${input.title}"?`,
  },
  async execute(input, ctx) {
    if (process.env.DROID_FROM_WEB !== "on") {
      throw new Error("Starting Droids from the website is turned off. Set DROID_FROM_WEB=on to allow it.");
    }
    return openDroidPr(input, (p) => ctx.emitData("droid", p, { id: p.runId }));
  },
});
