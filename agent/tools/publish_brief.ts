import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";

import { headlineOf } from "../../packages/engine/brief.ts";
import { briefIndexSchema, briefSchema, type BriefIndexEntry } from "../../packages/engine/schemas.ts";
import { openStore, readJson } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

// The web app serves saved briefs at /briefs/<runId>, on the deployment this agent runs in.
function siteOrigin(): string {
  const host =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : (process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL);
  return host ? `https://${host}` : "";
}

export default defineTool({
  description:
    "Publish a built brief and return its link. A person must approve every call. Call after build_brief. " +
    "When a Blob store is connected the brief is saved and `url` is its link. When `url` is null, the brief " +
    "stays visible only from this run in the web app: say so and give no link.",
  inputSchema: z.object({ runId: z.string() }),
  approval: {
    request: always(),
    prompt: ({ input }) => `Publish the Runway Radar brief for run ${input.runId}?`,
  },
  async execute({ runId }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const [json, html] = await Promise.all([readRequired(sandbox, `${dir}/brief.json`), readRequired(sandbox, `${dir}/brief.html`)]);
    const brief = briefSchema.parse(JSON.parse(json));
    const store = openStore(sandbox);

    let url: string | null = null;
    if (store.kind === "blob") {
      // Same run, same paths: a retried step overwrites instead of publishing a second copy.
      await store.write(`briefs/${runId}.json`, json);
      await store.write(`briefs/${runId}.html`, html);
      const approval = await readJson<BriefIndexEntry["approval"] | null>(store, `approvals/${runId}.json`, null);
      const headline = headlineOf(brief);
      const entry: BriefIndexEntry = {
        runId,
        runDate: brief.meta.runDate,
        runway: headline.runway,
        baselineRunway: brief.baselineRunway,
        changes: brief.signals.length,
        demo: brief.meta.demo,
        headline: headline.worst ? `${headline.worst.signal.competitor}: ${headline.worst.signal.change}` : "No material changes",
        ...(approval ? { approval } : {}),
      };
      const index = briefIndexSchema.safeParse(await readJson<unknown>(store, "briefs/index.json", []));
      const others = (index.success ? index.data : []).filter((e) => e.runId !== runId);
      await store.write("briefs/index.json", JSON.stringify([entry, ...others]));
      url = `${siteOrigin()}/briefs/${runId}`;
    }

    ctx.emitData("brief-published", { runId, url, stored: url !== null }, { id: `published-${runId}` });
    return { runId, url };
  },
});
