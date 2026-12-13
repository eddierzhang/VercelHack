import { defineTool } from "eve/tools";
import { z } from "zod";

import { runJobs } from "../lib/fanout";
import { fillProfile, profileSchema } from "../lib/profile";
import { openStore } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

const chainInput = {
  trigger: z.string().describe("A trigger from chains.json: price_cut, feature_launch, funding, model_price_drop, frontier_lab."),
  params: z.record(z.string(), z.number()).default({}).describe("Chain params, e.g. { cut: 0.3 } for a 30% price cut."),
};

const signal = z.object({
  id: z.string().describe("Short unique id, e.g. 'scribely-pro-price'."),
  competitor: z.string(),
  type: z.enum(["price", "launch", "funding"]),
  change: z.string().describe("One line: what changed, with before and after."),
  date: z.string().describe("When it was seen or announced (YYYY-MM-DD)."),
  sourceUrl: z.string(),
  source: z.literal("public").default("public"),
  ...chainInput,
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

type Result = { id: string; chainName: string; steps: string[]; runwayBefore: number; runwayAfter: number; runwayDelta: number };

export default defineTool({
  description:
    "Record this week's material changes and predictions, and run the matching cause-and-effect chain for each one " +
    "on the startup profile, in an isolated sandbox. Returns each chain's steps and the runway change in months. " +
    "Call after snapshot_competitors with only real changes; pass empty signals when nothing material changed. " +
    "For a one-off run, pass the startup's numbers as profile; otherwise profile.json is used.",
  inputSchema: z.object({
    runId: z.string(),
    signals: z.array(signal),
    predictions: z.array(prediction).max(9).default([]),
    profile: profileSchema.optional().describe("The startup's numbers for a one-off run. MRR, burn and cash must come from the user."),
  }),
  async execute({ runId, signals, predictions, profile: custom }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const filled = custom ? fillProfile(custom) : null;
    const [engine, profile, chains, snapshotMeta] = await Promise.all([
      readRequired(sandbox, "runway.py"),
      filled ? JSON.stringify(filled.profile) : readRequired(sandbox, "profile.json"),
      readRequired(sandbox, "chains.json"),
      readRequired(sandbox, `${dir}/snapshot.json`),
    ]);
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
    const { baselineRunway, results } = JSON.parse(run!.output) as { baselineRunway: number; results: Result[] };

    const analysis = {
      meta: JSON.parse(snapshotMeta),
      profile: JSON.parse(profile),
      profileSources: filled?.sources ?? null,
      baselineRunway,
      signals,
      predictions,
      results,
    };
    await sandbox.writeTextFile({ path: `${dir}/analysis.json`, content: JSON.stringify(analysis) });
    if (!analysis.meta.demo && !analysis.meta.adhoc) {
      await openStore(sandbox).write(`signals/${analysis.meta.runDate}.json`, JSON.stringify(signals));
    }

    return {
      runId,
      baselineRunway,
      assumedInputs: filled ? Object.keys(filled.sources).filter((k) => filled.sources[k] === "assumed") : [],
      results: results.map((r) => ({
        id: r.id,
        chain: r.chainName,
        steps: r.steps,
        runway: `${r.runwayBefore} → ${r.runwayAfter} months (${r.runwayDelta >= 0 ? "+" : ""}${r.runwayDelta})`,
      })),
    };
  },
});
