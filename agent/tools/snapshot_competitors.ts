import { defineTool } from "eve/tools";
import { z } from "zod";

import type { PageRecord } from "../../packages/engine/brief.ts";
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
    "text changed, the previous and current text so you can judge whether anything material changed. A competitor " +
    "whose fetch fails is listed under notChecked and does not stop the run. Also returns open predictions from " +
    "earlier weeks. Pass demo: true to use the recorded fixture of a fictional competitor, which always contains a change.",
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
    // The web app shows one row per competitor; each update replaces that competitor's row.
    const progress = (c: { id: string; name: string }, status: "running" | "done" | "failed", detail?: string) =>
      ctx.emitData("competitor", { runId, id: c.id, name: c.name, status, detail: detail ?? null }, { id: `competitor-${runId}-${c.id}` });

    if (demo) {
      const scribely = { id: "scribely", name: "Scribely (demo)" };
      progress(scribely, "running");
      const [before, after] = await Promise.all([
        readRequired(sandbox, "demo/previous.txt"),
        readRequired(sandbox, "demo/current.txt"),
      ]);
      const meta = { runId, runDate: today, demo: true, competitors: [scribely.name] };
      const pages: PageRecord[] = [
        { competitorId: scribely.id, competitor: scribely.name, kind: "pricing", url: "demo/current.txt", previousDate: null, previousText: before, currentText: after },
      ];
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      await sandbox.writeTextFile({ path: `${runDir(runId)}/pages.json`, content: JSON.stringify(pages) });
      progress(scribely, "done", "1 page changed");
      return {
        runId,
        demo: true,
        competitors: [
          {
            id: scribely.id,
            name: scribely.name,
            pages: [{ kind: "pricing", url: "demo/current.txt", changed: true, previousText: before, currentText: after }],
          },
        ],
        notChecked: [],
        previousPredictions,
      };
    }

    const all = JSON.parse(await readRequired(sandbox, "competitors.json")).competitors as Competitor[];
    const chosen = competitorIds?.length ? all.filter((c) => competitorIds.includes(c.id)) : all;
    if (!chosen.length) throw new Error(`No competitors match. Known: ${all.map((c) => c.id).join(", ")}`);

    const fetcher = await readRequired(sandbox, "fetch_pages.py");
    const backend = pickBackend();
    // One box per competitor. A box that fails is reported, and the others carry on.
    const outputs = await Promise.all(
      chosen.map(async (c) => {
        progress(c, "running");
        try {
          const [out] = await runJobs(
            [
              {
                name: `fetch-${c.id}`,
                internet: true,
                files: [
                  { path: "fetch_pages.py", content: fetcher },
                  { path: "competitor.json", content: JSON.stringify(c) },
                ],
                command: "python3 fetch_pages.py competitor.json",
              },
            ],
            backend,
          );
          return { pages: (JSON.parse(out!.output) as { pages: Page[] }).pages, failed: undefined };
        } catch (error) {
          return { pages: [] as Page[], failed: error instanceof Error ? error.message.slice(0, 300) : "fetch failed" };
        }
      }),
    );

    const competitors = [];
    const records: PageRecord[] = [];
    const notChecked: { competitor: string; page: string; url?: string; error: string }[] = [];
    for (const [i, out] of outputs.entries()) {
      const c = chosen[i]!;
      if (out.failed !== undefined) {
        records.push({ competitorId: c.id, competitor: c.name, kind: "all pages", url: c.pricingUrl ?? "", error: out.failed });
        notChecked.push({ competitor: c.name, page: "all pages", error: out.failed });
        competitors.push({ id: c.id, name: c.name, pages: [], error: out.failed });
        progress(c, "failed", out.failed);
        continue;
      }
      const report = [];
      let changedPages = 0;
      for (const p of out.pages) {
        if (!p.ok || !p.text) {
          const error = p.error ?? "empty page";
          report.push({ kind: p.kind, url: p.url, error });
          records.push({ competitorId: c.id, competitor: c.name, kind: p.kind, url: p.url, error });
          notChecked.push({ competitor: c.name, page: p.kind, url: p.url, error });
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
          changedPages++;
          const previousText = baseline.text.slice(0, EXCERPT);
          const currentText = p.text.slice(0, EXCERPT);
          report.push({ kind: p.kind, url: p.url, changed: true, since: baseline.date, previousText, currentText });
          records.push({ competitorId: c.id, competitor: c.name, kind: p.kind, url: p.url, previousDate: baseline.date, previousText, currentText });
        }
      }
      competitors.push({ id: c.id, name: c.name, pages: report });
      const failedPages = report.filter((r) => "error" in r).length;
      progress(
        c,
        "done",
        `${changedPages} of ${out.pages.length} pages changed` + (failedPages ? `, ${failedPages} not fetched` : ""),
      );
    }

    const meta = { runId, runDate: today, demo: false, competitors: chosen.map((c) => c.name) };
    await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
    await sandbox.writeTextFile({ path: `${runDir(runId)}/pages.json`, content: JSON.stringify(records) });
    return {
      runId,
      backend: describeBackend(backend, chosen.length),
      storage: store.kind,
      competitors,
      notChecked,
      previousPredictions,
    };
  },
});
