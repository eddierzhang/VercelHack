import { defineTool } from "eve/tools";
import { z } from "zod";

import type { PageRecord } from "../../packages/engine/brief.ts";
import { loadCompetitors, type Competitor } from "../lib/competitors";
import { describeBackend, pickBackend, runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { newRunId, readRequired, runDir } from "../lib/workspace";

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
    "earlier weeks. Pass demo: true to use the recorded fixture of three fictional competitors, which always contains " +
    "changes. Pass competitors for a one-off run against competitors you found yourself: their current pages are " +
    "returned as a first look, and nothing is saved to the weekly history.",
  inputSchema: z.object({
    demo: z.boolean().default(false).describe("Use the recorded demo fixture instead of live pages."),
    competitorIds: z.array(z.string()).optional().describe("Competitor ids. Omit for all watched competitors."),
    competitors: z
      .array(
        z.object({
          name: z.string(),
          url: z.string().describe("Homepage; the pricing page's site root when you only have that."),
          pricingUrl: z.string(),
          changelogUrl: z.string().optional(),
          newsQuery: z.string().optional().describe("Defaults to the quoted name."),
          whyPicked: z.string().describe("One line: same buyer, same core job. 'Named by you' when the person listed it."),
        }),
      )
      .min(1)
      .max(5)
      .optional()
      .describe("One-off run: the competitors the person named, or ones you found for them. Replaces competitors.json for this run."),
  }),
  async execute({ demo, competitorIds, competitors: adhoc }, ctx) {
    const sandbox = await ctx.getSandbox();
    const store = openStore(sandbox);
    const runId = newRunId();
    const today = new Date().toISOString().slice(0, 10);
    const previousPredictions = await readJson<unknown[]>(store, "predictions.json", []);
    // The web app shows one row per competitor; each update replaces that competitor's row.
    const progress = (c: { id: string; name: string }, status: "running" | "done" | "failed", detail?: string) =>
      ctx.emitData("competitor", { runId, id: c.id, name: c.name, status, detail: detail ?? null }, { id: `competitor-${runId}-${c.id}` });

    if (demo) {
      // Recorded fixture: three fictional competitors, one previous/current pair per page.
      // The web app serves each current page at /demo/<id>/<kind>.txt for source links.
      const fixture = JSON.parse(await readRequired(sandbox, "demo/competitors.json")) as {
        competitors: { id: string; name: string; pages: string[] }[];
      };
      const records: PageRecord[] = [];
      const competitors = [];
      for (const c of fixture.competitors) {
        progress(c, "running");
        const pages = [];
        let changed = 0;
        for (const kind of c.pages) {
          const [before, after] = await Promise.all([
            readRequired(sandbox, `demo/${c.id}/${kind}.previous.txt`),
            readRequired(sandbox, `demo/${c.id}/${kind}.current.txt`),
          ]);
          const url = `demo/${c.id}/${kind}.txt`;
          if (before === after) {
            pages.push({ kind, url, changed: false, since: "last week" });
            continue;
          }
          changed++;
          pages.push({ kind, url, changed: true, since: "last week", previousText: before, currentText: after });
          records.push({ competitorId: c.id, competitor: c.name, kind, url, previousDate: null, previousText: before, currentText: after });
        }
        competitors.push({ id: c.id, name: c.name, pages });
        progress(c, "done", `${changed} of ${c.pages.length} pages changed`);
      }
      const meta = { runId, runDate: today, demo: true, competitors: fixture.competitors.map((c) => c.name) };
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      await sandbox.writeTextFile({ path: `${runDir(runId)}/pages.json`, content: JSON.stringify(records) });
      return { runId, demo: true, competitors, notChecked: [], previousPredictions };
    }

    // The reviewed list plus the competitors earlier scans added on their own.
    const { watched: all, config: watchConfig } = await loadCompetitors(sandbox, store);
    // A one-off run never looks for new competitors to add to the weekly watchlist.
    const config = adhoc ? { ...watchConfig, enabled: false } : watchConfig;
    const chosen: Competitor[] = adhoc
      ? adhoc.map((c, i) => ({
          id: c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `competitor-${i + 1}`,
          name: c.name,
          pricingUrl: c.pricingUrl,
          changelogUrl: c.changelogUrl ?? null,
          newsQuery: c.newsQuery ?? `"${c.name}"`,
        }))
      : competitorIds?.length
        ? all.filter((c) => competitorIds.includes(c.id))
        : all;
    if (!chosen.length) throw new Error(`No competitors match. Known: ${all.map((c) => c.id).join(", ")}`);

    const fetcher = await readRequired(sandbox, "fetch_pages.py");
    const backend = pickBackend();
    // News searches for our category: where the analyst looks for competitors not watched yet.
    const leadsJob = Promise.all(
      (config.enabled ? config.searches.slice(0, 4) : []).map(async (query, i) => {
        try {
          const [out] = await runJobs(
            [
              {
                name: `leads-${i}`,
                internet: true,
                files: [
                  { path: "fetch_pages.py", content: fetcher },
                  { path: "competitor.json", content: JSON.stringify({ id: `leads-${i}`, name: query, newsQuery: query }) },
                ],
                command: "python3 fetch_pages.py competitor.json",
              },
            ],
            backend,
          );
          const page = (JSON.parse(out!.output) as { pages: Page[] }).pages.find((p) => p.kind === "news");
          return page?.ok && page.text ? { search: query, headlines: page.text.slice(0, 3000) } : null;
        } catch {
          return null; // leads are a bonus; a failed search never stops the scan
        }
      }),
    );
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
      if (adhoc) {
        // One-off run: no last week to compare with, and nothing goes into the weekly store.
        for (const p of out.pages) {
          if (!p.ok || !p.text) {
            const error = p.error ?? "empty page";
            report.push({ kind: p.kind, url: p.url, error });
            records.push({ competitorId: c.id, competitor: c.name, kind: p.kind, url: p.url, error });
            notChecked.push({ competitor: c.name, page: p.kind, url: p.url, error });
            continue;
          }
          const currentText = p.text.slice(0, EXCERPT);
          report.push({ kind: p.kind, url: p.url, firstLook: true, currentText });
          records.push({ competitorId: c.id, competitor: c.name, kind: p.kind, url: p.url, currentText });
        }
        competitors.push({ id: c.id, name: c.name, pages: report });
        progress(c, "done", `first look at ${report.filter((r) => !("error" in r)).length} pages`);
        continue;
      }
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

    const leads = (await leadsJob).filter((l) => l !== null);
    const meta = {
      runId,
      runDate: today,
      demo: false,
      adhoc: Boolean(adhoc),
      competitors: chosen.map((c) => c.name),
      ...(adhoc ? { found: adhoc.map(({ name, url, pricingUrl, whyPicked }) => ({ name, url, pricingUrl, whyPicked })) } : {}),
    };
    await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
    await sandbox.writeTextFile({ path: `${runDir(runId)}/pages.json`, content: JSON.stringify(records) });
    return {
      runId,
      backend: describeBackend(backend, chosen.length),
      storage: store.kind,
      competitors,
      notChecked,
      previousPredictions,
      // For add_competitors: recent headlines in our category, and who is already watched.
      newCompetitorLeads: config.enabled ? { watched: all.map((c) => c.name), blocked: config.blocked, maxPerScan: config.maxPerScan, headlines: leads } : null,
    };
  },
});
