import { defineTool } from "eve/tools";
import { z } from "zod";

import { assembleBrief, headlineOf, type PageRecord } from "../../packages/engine/brief.ts";
import { baselineSchema, briefIndexSchema, chainsFileSchema, profileSchema, resultSchema } from "../../packages/engine/schemas.ts";
import { runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

type StoredPrediction = { id: string; competitor: string; prediction: string; madeOn: string; status: string };

export default defineTool({
  description:
    "Build this week's brief from the run's chains and predictions. Call after run_chains. Pass the one " +
    "question for the team and the status of every earlier prediction (from snapshot_competitors). This week's " +
    "predictions are saved so next week's run can score them. The person sees the draft in the web app.",
  inputSchema: z.object({
    runId: z.string(),
    question: z.string().min(10).max(300).describe("One question for the team. Never a recommendation to cut prices or hire."),
    scorecard: z
      .array(z.object({ id: z.string(), status: z.enum(["came true", "missed", "open"]) }))
      .default([])
      .describe("Status of each earlier prediction, by id."),
  }),
  async execute({ runId, question, scorecard }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const [builder, analysisText, profileText, chainsText, pagesText] = await Promise.all([
      readRequired(sandbox, "build_brief.py"),
      readRequired(sandbox, `${dir}/analysis.json`),
      readRequired(sandbox, "profile.json"),
      readRequired(sandbox, "chains.json"),
      sandbox.readTextFile({ path: `${dir}/pages.json` }),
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
    // Demo and one-off runs leave the weekly history alone.
    const keepHistory = !analysis.meta.demo && !analysis.meta.adhoc;
    if (keepHistory) await store.write("predictions.json", JSON.stringify([...updated, ...fresh]));

    // Last week's published headline, for "since last week". Sample runs are not compared.
    const index = briefIndexSchema.safeParse(await readJson<unknown>(store, "briefs/index.json", []));
    const last = (index.success ? index.data : [])
      .filter((entry) => keepHistory && !entry.demo && entry.runId < runId)
      .sort((a, b) => b.runId.localeCompare(a.runId))[0];

    const brief = assembleBrief({
      runId,
      runDate: analysis.meta.runDate,
      demo: Boolean(analysis.meta.demo),
      profile: profileSchema.parse(analysis.profile ?? JSON.parse(profileText)),
      chains: chainsFileSchema.parse(JSON.parse(chainsText)).chains,
      baseline: baselineSchema.parse(analysis.baseline),
      results: z.array(resultSchema).parse(analysis.results),
      signals: analysis.signals,
      predictions: analysis.predictions,
      dismissed: analysis.dismissed ?? [],
      pages: pagesText ? (JSON.parse(pagesText) as PageRecord[]) : [],
      previous: last && keepHistory ? { runId: last.runId, runDate: last.runDate, runway: last.runway } : null,
      scorecard: keepHistory ? updated : [],
      question,
    });
    // Competitors that were watched but had no page record still belong in the brief's list.
    brief.meta.competitors = [...new Set([...(analysis.meta.competitors as string[]), ...brief.meta.competitors])];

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
    await sandbox.writeTextFile({ path: `${dir}/brief.json`, content: JSON.stringify(brief) });
    await sandbox.writeTextFile({ path: `${dir}/brief.html`, content: built!.output });

    // The web app renders the draft from this.
    ctx.emitData("brief-draft", brief, { id: `brief-${runId}` });
    const headline = headlineOf(brief);
    return {
      runId,
      briefPath: `${dir}/brief.html`,
      headlineRunway: headline.runway,
      changes: brief.signals.length,
      notChecked: brief.notChecked.length,
      predictionsSaved: keepHistory ? fresh.length : 0,
    };
  },
});
