import { defineTool } from "eve/tools";
import { z } from "zod";

import { describeBackend, pickBackend, runJobs } from "../lib/fanout";
import { newRunId, readRequired, runDir } from "../lib/workspace";

type ScenarioResult = {
  scenario: string;
  name: string;
  paths: number;
  terminal_return: Record<string, number>;
  prob_loss: number;
  prob_loss_10: number;
  cvar95: number;
  max_drawdown: { p50: number; p95: number };
  asset_median_return: Record<string, number>;
  runtime_seconds: number;
};

const round = (x: number) => Math.round(x * 1000) / 1000;

export default defineTool({
  description:
    "Run the portfolio stress test. Starts one isolated sandbox per market scenario in parallel, " +
    "simulates a year of weekly returns in each, and saves the combined results. " +
    "Returns a run id and a compact table of risk numbers per scenario (returns are fractions, -0.1 = -10%).",
  inputSchema: z.object({
    scenarioIds: z
      .array(z.string())
      .optional()
      .describe("Scenario ids from scenarios.json to run. Omit to run all of them."),
    paths: z.number().int().min(1000).max(200000).default(20000).describe("Simulated paths per scenario."),
  }),
  async execute({ scenarioIds, paths }, ctx) {
    const sandbox = await ctx.getSandbox();
    const [simulatePy, scenariosJson, portfolioJson] = await Promise.all([
      readRequired(sandbox, "simulate.py"),
      readRequired(sandbox, "scenarios.json"),
      readRequired(sandbox, "portfolio.json"),
    ]);
    const spec = JSON.parse(scenariosJson) as { market: unknown; scenarios: { id: string }[] };
    const known = spec.scenarios.map((s) => s.id);
    const ids = scenarioIds?.length ? scenarioIds : known;
    const unknown = ids.filter((id) => !known.includes(id));
    if (unknown.length) throw new Error(`Unknown scenarios: ${unknown.join(", ")}. Known: ${known.join(", ")}`);

    const files = [
      { path: "simulate.py", content: simulatePy },
      { path: "scenarios.json", content: scenariosJson },
      { path: "portfolio.json", content: portfolioJson },
    ];
    const backend = pickBackend();
    const outputs = await runJobs(
      ids.map((id) => ({
        name: id,
        files,
        needsNumpy: true,
        command: `python3 simulate.py --portfolio portfolio.json --scenarios scenarios.json --scenario ${id} --paths ${paths}`,
      })),
      backend,
    );
    const results = outputs.map((o) => JSON.parse(o.output) as ScenarioResult);

    const runId = newRunId();
    const combined = {
      meta: { run_date: new Date().toISOString().slice(0, 10), backend: describeBackend(backend, ids.length), run_id: runId },
      portfolio: JSON.parse(portfolioJson),
      market: spec.market,
      results,
    };
    await sandbox.writeTextFile({ path: `${runDir(runId)}/results.json`, content: JSON.stringify(combined) });

    return {
      runId,
      backend: combined.meta.backend,
      wallClockSeconds: Math.max(...outputs.map((o) => o.seconds)),
      scenarios: results.map((r) => ({
        id: r.scenario,
        name: r.name,
        median: round(r.terminal_return.p50),
        p5: round(r.terminal_return.p5),
        p95: round(r.terminal_return.p95),
        avgWorst5pct: round(-r.cvar95),
        probLoss: round(r.prob_loss),
        probLossOver10pct: round(r.prob_loss_10),
        maxDrawdownP95: round(r.max_drawdown.p95),
        assetMedians: Object.fromEntries(Object.entries(r.asset_median_return).map(([k, v]) => [k, round(v)])),
      })),
    };
  },
});
