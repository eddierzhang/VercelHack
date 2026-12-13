import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";

import { hasBlob } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

// The web app serves saved briefs at /briefs/<runId>, on the deployment this agent runs in.
function siteOrigin(): string | null {
  const host =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : (process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL);
  return host ? `https://${host}` : null;
}

export default defineTool({
  description:
    "Publish a built brief and return its link. A person must approve every call. Call after build_brief. " +
    "The brief is shown to the person in the web app; when a Blob store is connected it is also saved and " +
    "`url` is its link. When `url` is null, say the brief is shown in the app and give no link.",
  inputSchema: z.object({ runId: z.string() }),
  approval: {
    request: always(),
    prompt: ({ input }) => `Publish the Runway Radar brief for run ${input.runId}?`,
  },
  async execute({ runId }, ctx) {
    const sandbox = await ctx.getSandbox();
    const html = await readRequired(sandbox, `${runDir(runId)}/brief.html`);

    let url: string | null = null;
    if (hasBlob()) {
      const { put } = await import("@vercel/blob");
      // Same run, same pathname: a retried step overwrites instead of publishing a second copy.
      await put(`briefs/${runId}.html`, html, {
        access: "private",
        contentType: "text/html; charset=utf-8",
        addRandomSuffix: false,
        allowOverwrite: true,
      });
      url = `${siteOrigin() ?? ""}/briefs/${runId}`;
    }

    // Send the page to the web app so it can show the brief in place.
    ctx.emitData("brief", { runId, url, html }, { id: `brief-${runId}` });
    return { runId, url };
  },
});
