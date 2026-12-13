import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";

import { readRequired, runDir } from "../lib/workspace";

export default defineTool({
  description:
    "Publish a built brief to Vercel Blob and return its link. A person must approve every call. " +
    "Call after build_brief, then post the link and the runway change on each affected competitor's card.",
  inputSchema: z.object({ runId: z.string() }),
  approval: {
    request: always(),
    prompt: ({ input }) => `Publish the Runway Radar brief for run ${input.runId}?`,
  },
  async execute({ runId }, ctx) {
    const sandbox = await ctx.getSandbox();
    const html = await readRequired(sandbox, `${runDir(runId)}/brief.html`);
    const { put } = await import("@vercel/blob");
    // Same run, same pathname: a retried step overwrites instead of publishing a second copy.
    const blob = await put(`briefs/${runId}.html`, html, {
      access: "public",
      contentType: "text/html; charset=utf-8",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return { runId, url: blob.url };
  },
});
