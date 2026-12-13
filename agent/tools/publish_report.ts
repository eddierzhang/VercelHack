import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";

import { readRequired, runDir } from "../lib/workspace";

export default defineTool({
  description:
    "Publish a built report to Vercel Blob and return its link. A person must approve every call. " +
    "Call after build_report, then share the returned URL.",
  inputSchema: z.object({ runId: z.string() }),
  approval: {
    request: always(),
    prompt: ({ input }) => `Publish the stress-test report for run ${input.runId}?`,
  },
  async execute({ runId }, ctx) {
    const sandbox = await ctx.getSandbox();
    const html = await readRequired(sandbox, `${runDir(runId)}/report.html`);
    const { put } = await import("@vercel/blob");
    // Idempotent: the same run always writes the same pathname, so a retried step
    // overwrites instead of publishing a second copy.
    const blob = await put(`stress-tests/${runId}.html`, html, {
      access: "public",
      contentType: "text/html; charset=utf-8",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return { runId, url: blob.url };
  },
});
