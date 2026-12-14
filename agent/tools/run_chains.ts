import { defineTool } from "eve/tools";
import { z } from "zod";

import { runCombined } from "../../packages/engine/engine.ts";
import { chainsFileSchema, profileSchema } from "../../packages/engine/schemas.ts";
import { runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

const chainInput = {
  trigger: z.string().describe("A trigger from chains.json: price_cut, feature_launch, funding, model_price_drop, frontier_lab, or other_event for a move none of those fit."),
  params: z
    .record(z.string(), z.number())
    .default({})
    .describe("Chain params, e.g. { cut: 0.3 } for a 30% price cut. For other_event: growthChange, churnChange, marginChange (fractions), monthlyCostChange (dollars) and months; give only the ones the move affects."),
};

const signal = z.object({
  id: z.string().describe("Short unique id, e.g. 'scribely-pro-price'."),
  competitor: z.string(),
  type: z.enum(["price", "launch", "funding", "other"]).describe("other: a move that is not a price change, a launch or a funding round."),
  change: z.string().describe("One line: what changed, with before and after."),
  date: z.string().describe("When it was seen or announced (YYYY-MM-DD)."),
  sourceUrl: z.string(),
  source: z.literal("public").default("public"),
  competitorId: z.string().optional().describe("The competitor's id from snapshot_competitors, so the brief can show the page's before and after text."),
  pageKind: z.string().optional().describe("The kind of the page the change was read from: pricing, changelog or news."),
  ...chainInput,
});

const dismissed = z.object({
  competitor: z.string(),
  page: z.string().describe("The kind of page: pricing, changelog or news."),
  reason: z.string().max(200).describe("One line on why this difference is not material, e.g. 'reworded the footer'."),
});

const prediction = z.object({
  id: z.string(),
  competitor: z.string(),
  prediction: z.string().describe("What they may ship in the next 90 days, one line."),
  confidence: z.enum(["low", "medium", "high"]),
  confidenceWhy: z.string().describe("One sentence of reasoning. No percentages."),
  evidence: z.array(z.object({ text: z.string(), url: z.string() })).min(2),
  whatWouldChangeMind: z.string(),
  ...chainInput,
});

type Result = { id: string; chainName: string; steps: string[]; runwayBefore: number; runwayAfter: number; runwayDelta: number; runwayRange: [number, number] };

export default defineTool({
  description:
    "Record this week's material changes and predictions, and run the matching cause-and-effect chain for each one " +
    "on the startup profile, in an isolated sandbox. Returns each chain's steps and the runway change in months. " +
    "Call after snapshot_competitors with only real changes; pass empty signals when nothing material changed. " +
    "List every changed page you decided was not material under dismissed, with a one-line reason. " +
    "Every runway figure you report must come from this tool's results, never from your own arithmetic.",
  inputSchema: z.object({
    runId: z.string(),
    signals: z.array(signal),
    predictions: z.array(prediction).max(9).default([]),
    dismissed: z.array(dismissed).default([]),
  }),
  async execute({ runId, signals, predictions, dismissed }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const [engine, profile, chains, snapshotMeta] = await Promise.all([
      readRequired(sandbox, "runway.py"),
      readRequired(sandbox, "profile.json"),
      readRequired(sandbox, "chains.json"),
      readRequired(sandbox, `${dir}/snapshot.json`),
    ]);
    // An other_event is the analyst's own estimate, so it is kept within plausible bounds.
    const LIMITS: Record<string, [number, number]> = { growthChange: [-0.05, 0.05], churnChange: [-0.03, 0.03], marginChange: [-0.15, 0.15], monthlyCostChange: [-500_000, 500_000], months: [1, 24] };
    for (const x of [...signals, ...predictions]) {
      if (x.trigger !== "other_event") continue;
      for (const [name, value] of Object.entries(x.params)) {
        const limit = LIMITS[name];
        if (limit) x.params[name] = Math.min(limit[1], Math.max(limit[0], value));
      }
    }
    const items = [...signals, ...predictions].map((x) => ({ id: x.id, trigger: x.trigger, params: x.params }));
    const ids = new Set(items.map((i) => i.id));
    if (ids.size !== items.length) throw new Error("Signal and prediction ids must be unique.");

    const [run] = await runJobs([
      {
        name: `chains-${runId}`,
        files: [
          { path: "runway.py", content: engine },
          { path: "profile.json", content: profile },
          { path: "chains.json", content: chains },
          { path: "items.json", content: JSON.stringify(items) },
        ],
        command: "python3 runway.py --profile profile.json --chains chains.json --items items.json",
      },
    ]);
    const { baselineRunway, baseline, results } = JSON.parse(run!.output) as { baselineRunway: number; baseline: unknown; results: Result[] };

    const analysis = { meta: JSON.parse(snapshotMeta), baselineRunway, baseline, signals, predictions, dismissed, results };
    await sandbox.writeTextFile({ path: `${dir}/analysis.json`, content: JSON.stringify(analysis) });
    // A demo or a first run on a visitor's business is not part of the weekly record.
    if (!analysis.meta.demo && !analysis.meta.firstRun) {
      const store = openStore(sandbox);
      const key = `signals/${analysis.meta.runDate}.json`;
      // A change entered by hand joins the day's signals; it is not a scan, so it leaves the last-scan record alone.
      if (analysis.meta.reported) {
        await store.write(key, JSON.stringify([...(await readJson<unknown[]>(store, key, [])), ...signals]));
      } else {
        await store.write(key, JSON.stringify(signals));
        // Every live scan passes through here, including one that finds nothing and publishes no
        // brief, so this is where "when was the last scan" is recorded for the web app.
        await store.write("scans/latest.json", JSON.stringify({ runId, at: new Date().toISOString(), changes: signals.length, baselineRunway }));
      }
    }

    // Several changes at once do not cost what one costs: all of a group go through one projection,
    // so three changes of -0.5 months each come out at about three times that, compounded.
    const together = (group: { id: string; trigger: string; params: Record<string, number> }[], label: string) => {
      if (group.length < 2) return null;
      try {
        const all = runCombined(profileSchema.parse(JSON.parse(profile)), chainsFileSchema.parse(JSON.parse(chains)).chains, group.map((x) => ({ id: x.id, trigger: x.trigger, params: x.params })));
        return { label, count: group.length, runway: `${all.runwayBefore} → ${all.runwayAfter} months (${all.runwayDelta >= 0 ? "+" : ""}${all.runwayDelta})` };
      } catch {
        return null;
      }
    };
    const combined = [together(signals, "All of this week's changes together"), together(predictions, "If all of the predictions happen")].filter((c) => c !== null);

    return {
      runId,
      baselineRunway,
      // Quote these when there are several changes or predictions; never add the single figures up yourself.
      combined,
      results: results.map((r) => ({
        id: r.id,
        chain: r.chainName,
        steps: r.steps,
        runway: `${r.runwayBefore} → ${r.runwayAfter} months (${r.runwayDelta >= 0 ? "+" : ""}${r.runwayDelta}), range ${r.runwayRange[0]} to ${r.runwayRange[1]}`,
      })),
    };
  },
});
