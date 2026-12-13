import { defineTool } from "eve/tools";
import { z } from "zod";

import { runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

type StoredPrediction = { id: string; competitor: string; prediction: string; madeOn: string; status: string };

export default defineTool({
  description:
    "Build this week's brief page from the run's chains and predictions. Call after run_chains. Pass the one " +
    "question for the team and the status of every earlier prediction (from snapshot_competitors). This week's " +
    "predictions are saved so next week's run can score them.",
  inputSchema: z.object({
    runId: z.string(),
    question: z.string().min(10).max(300).describe("One question for the team. Never a recommendation to cut prices or hire."),
    scorecard: z
      .array(z.object({ id: z.string(), status: z.enum(["came true", "missed", "open"]) }))
      .default([])
      .describe("Status of each earlier prediction, by id."),
    competitorPrices: z
      .record(z.string(), z.string())
      .default({})
      .describe("One-off runs: each competitor's current main price as read from its page, by name, e.g. { Otter: '$16.99/seat/mo (Pro)' }."),
  }),
  async execute({ runId, question, scorecard, competitorPrices: prices }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const [builder, analysisText] = await Promise.all([
      readRequired(sandbox, "build_brief.py"),
      readRequired(sandbox, `${dir}/analysis.json`),
    ]);
    const analysis = JSON.parse(analysisText);
    const store = openStore(sandbox);

    // Update the running prediction record (not for demo runs).
    const past = await readJson<StoredPrediction[]>(store, "predictions.json", []);
    const status = new Map(scorecard.map((s) => [s.id, s.status]));
    const updated = past.map((p) => ({ ...p, status: status.get(p.id) ?? p.status }));
    const fresh: StoredPrediction[] = analysis.predictions.map((p: { id: string; competitor: string; prediction: string }) => ({
      id: `${analysis.meta.runDate}-${p.id}`,
      competitor: p.competitor,
      prediction: p.prediction,
      madeOn: analysis.meta.runDate,
      status: "open",
    }));
    const keepHistory = !analysis.meta.demo && !analysis.meta.adhoc;
    if (keepHistory) await store.write("predictions.json", JSON.stringify([...updated, ...fresh]));

    const brief = {
      meta: {
        runDate: analysis.meta.runDate,
        startup: analysis.profile?.name ?? JSON.parse(await readRequired(sandbox, "profile.json")).name,
        competitors: analysis.meta.competitors,
        demo: analysis.meta.demo,
        adhoc: Boolean(analysis.meta.adhoc),
      },
      profile: analysis.profile,
      profileSources: analysis.profileSources,
      found: (analysis.meta.found ?? []).map((f: { name: string }) => ({ ...f, currentPrice: prices[f.name] ?? "" })),
      baselineRunway: analysis.baselineRunway,
      signals: analysis.signals,
      predictions: analysis.predictions,
      results: analysis.results,
      scorecard: keepHistory ? updated : [],
      question,
    };
    const [built] = await runJobs([
      {
        name: `brief-${runId}`,
        files: [
          { path: "build_brief.py", content: builder },
          { path: "brief.json", content: JSON.stringify(brief) },
        ],
        command: "python3 build_brief.py brief.json brief.html",
        outputFile: "brief.html",
      },
    ]);
    await sandbox.writeTextFile({ path: `${dir}/brief.html`, content: built!.output });
    return { runId, briefPath: `${dir}/brief.html`, bytes: built!.output.length, predictionsSaved: keepHistory ? fresh.length : 0 };
  },
});
