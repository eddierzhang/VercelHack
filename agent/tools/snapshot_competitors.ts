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
    "open predictions from earlier weeks. Pass demo: true to use the recorded fixture of three fictional competitors, " +
    "which always contains changes. Pass competitors for a one-off run against competitors you found yourself: " +
    "their current pages are returned as a first look, and nothing is saved to the weekly history.",
  inputSchema: z.object({
    demo: z.boolean().default(false).describe("Use the recorded demo fixture instead of live pages."),
    competitorIds: z.array(z.string()).optional().describe("Ids from competitors.json. Omit for all."),
    competitors: z
      .array(
        z.object({
          name: z.string(),
          url: z.string().describe("Homepage."),
          pricingUrl: z.string(),
          changelogUrl: z.string().optional(),
          newsQuery: z.string().optional().describe("Defaults to the quoted name."),
          whyPicked: z.string().describe("One line: same buyer, same core job."),
        }),
      )
      .min(1)
      .max(3)
      .optional()
      .describe("One-off run: competitors found for a startup the user named. Replaces competitors.json for this run."),
  }),
  async execute({ demo, competitorIds, competitors: adhoc }, ctx) {
    const sandbox = await ctx.getSandbox();
    const store = openStore(sandbox);
    const runId = newRunId();
    const today = new Date().toISOString().slice(0, 10);
    const previousPredictions = await readJson<unknown[]>(store, "predictions.json", []);

    if (demo) {
      // Recorded fixture: three fictional competitors, one page pair per kind.
      // The web app serves each current page at /demo/<id>/<kind>.txt for source links.
      const fixture = JSON.parse(await readRequired(sandbox, "demo/competitors.json")) as {
        competitors: { id: string; name: string; pages: string[] }[];
      };
      const competitors = await Promise.all(
        fixture.competitors.map(async (c) => ({
          id: c.id,
          name: c.name,
          pages: await Promise.all(
            c.pages.map(async (kind) => {
              const [before, after] = await Promise.all([
                readRequired(sandbox, `demo/${c.id}/${kind}.previous.txt`),
                readRequired(sandbox, `demo/${c.id}/${kind}.current.txt`),
              ]);
              const url = `demo/${c.id}/${kind}.txt`;
              return before === after
                ? { kind, url, changed: false, since: "last week" }
                : { kind, url, changed: true, since: "last week", previousText: before, currentText: after };
            }),
          ),
        })),
      );
      const meta = { runId, runDate: today, demo: true, competitors: competitors.map((c) => c.name) };
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      return { runId, demo: true, competitors, previousPredictions };
    }

    const all = JSON.parse(await readRequired(sandbox, "competitors.json")).competitors as Competitor[];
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

    if (adhoc) {
      // One-off run: no history to compare with, and nothing is saved to the weekly store.
      const found = adhoc.map((c, i) => {
        const { pages } = JSON.parse(outputs[i]!.output) as { pages: Page[] };
        return {
          name: c.name,
          url: c.url,
          pricingUrl: c.pricingUrl,
          whyPicked: c.whyPicked,
          pages: pages.map((p) =>
            p.ok && p.text
              ? { kind: p.kind, url: p.url, firstLook: true, currentText: p.text.slice(0, EXCERPT) }
              : { kind: p.kind, url: p.url, error: p.error ?? "empty page" },
          ),
        };
      });
      const meta = {
        runId,
        runDate: today,
        demo: false,
        adhoc: true,
        competitors: adhoc.map((c) => c.name),
        found: adhoc.map(({ name, url, pricingUrl, whyPicked }) => ({ name, url, pricingUrl, whyPicked })),
      };
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      return { runId, adhoc: true, backend: describeBackend(backend, chosen.length), competitors: found };
    }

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
