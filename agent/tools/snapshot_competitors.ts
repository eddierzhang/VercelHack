import { defineTool } from "eve/tools";
import { z } from "zod";

import { describeBackend, pickBackend, runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { newRunId, readRequired, runDir } from "../lib/workspace";

type Competitor = { id: string; name: string; pricingUrl?: string | null; changelogUrl?: string | null; newsQuery?: string };
type Page = { kind: string; url: string; ok: boolean; text?: string; error?: string };
type Snapshot = { date: string; hash: string; text: string; url: string };

const EXCERPT = 6000;

async function sha(text: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export default defineTool({
  description:
    "Start this week's run: fetch each competitor's pricing page, changelog and recent news, one isolated sandbox " +
    "per competitor, and compare each page with last week's saved copy. Returns a run id and, for every page whose " +
    "text changed, the previous and current text so you can judge whether anything material changed. Also returns " +
    "open predictions from earlier weeks. Pass demo: true to use the recorded fixture of a fictional competitor, " +
    "which always contains a change.",
  inputSchema: z.object({
    demo: z.boolean().default(false).describe("Use the recorded demo fixture instead of live pages."),
    competitorIds: z.array(z.string()).optional().describe("Ids from competitors.json. Omit for all."),
  }),
  async execute({ demo, competitorIds }, ctx) {
    const sandbox = await ctx.getSandbox();
    const store = openStore(sandbox);
    const runId = newRunId();
    const today = new Date().toISOString().slice(0, 10);
    const previousPredictions = await readJson<unknown[]>(store, "predictions.json", []);

    if (demo) {
      const [before, after] = await Promise.all([
        readRequired(sandbox, "demo/previous.txt"),
        readRequired(sandbox, "demo/current.txt"),
      ]);
      const meta = { runId, runDate: today, demo: true, competitors: ["Scribely (demo)"] };
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      return {
        runId,
        demo: true,
        competitors: [
          {
            id: "scribely",
            name: "Scribely (demo)",
            pages: [{ kind: "pricing", url: "demo/current.txt", changed: true, previousText: before, currentText: after }],
          },
        ],
        previousPredictions,
      };
    }

    const all = JSON.parse(await readRequired(sandbox, "competitors.json")).competitors as Competitor[];
    const chosen = competitorIds?.length ? all.filter((c) => competitorIds.includes(c.id)) : all;
    if (!chosen.length) throw new Error(`No competitors match. Known: ${all.map((c) => c.id).join(", ")}`);

    const fetcher = await readRequired(sandbox, "fetch_pages.py");
    const backend = pickBackend();
    const outputs = await runJobs(
      chosen.map((c) => ({
        name: `fetch-${c.id}`,
        internet: true,
        files: [
          { path: "fetch_pages.py", content: fetcher },
          { path: "competitor.json", content: JSON.stringify(c) },
        ],
        command: "python3 fetch_pages.py competitor.json",
      })),
      backend,
    );

    const competitors = [];
    for (const [i, out] of outputs.entries()) {
      const c = chosen[i]!;
      const { pages } = JSON.parse(out.output) as { pages: Page[] };
      const report = [];
      for (const p of pages) {
        if (!p.ok || !p.text) {
          report.push({ kind: p.kind, url: p.url, error: p.error ?? "empty page" });
          continue;
        }
        const key = `snapshots/${c.id}/${p.kind}`;
        const previous = await readJson<Snapshot | null>(store, `${key}.latest.json`, null);
        const current: Snapshot = { date: today, hash: await sha(p.text), text: p.text, url: p.url };
        await store.write(`${key}/${today}.txt`, p.text);
        // Keep last week's copy as the baseline when the same day is fetched twice.
        if (!previous || previous.date !== today) {
          if (previous) await store.write(`${key}.previous.json`, JSON.stringify(previous));
          await store.write(`${key}.latest.json`, JSON.stringify(current));
        }
        const baseline =
          previous && previous.date === today
            ? await readJson<Snapshot | null>(store, `${key}.previous.json`, null)
            : previous;
        if (!baseline) {
          report.push({ kind: p.kind, url: p.url, firstSnapshot: true, currentText: p.text.slice(0, EXCERPT) });
        } else if (baseline.hash === current.hash) {
          report.push({ kind: p.kind, url: p.url, changed: false, since: baseline.date });
        } else {
          report.push({
            kind: p.kind,
            url: p.url,
            changed: true,
            since: baseline.date,
            previousText: baseline.text.slice(0, EXCERPT),
            currentText: p.text.slice(0, EXCERPT),
          });
        }
      }
      competitors.push({ id: c.id, name: c.name, pages: report });
    }

    const meta = { runId, runDate: today, demo: false, competitors: chosen.map((c) => c.name) };
    await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
    return {
      runId,
      backend: describeBackend(backend, chosen.length),
      storage: store.kind,
      competitors,
      previousPredictions,
    };
  },
});
