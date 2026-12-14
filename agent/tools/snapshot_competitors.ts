import { defineTool } from "eve/tools";
import { z } from "zod";

import type { PageRecord } from "../../packages/engine/brief.ts";
import { estimatedLifetime, STRENGTHS } from "../../packages/engine/pressure.ts";
import { profileSchema } from "../../packages/engine/schemas.ts";
import { inventPage, raisePrices, simulateSchema } from "../../packages/engine/simulate.ts";
import { ADDED_PATH, loadCompetitors, type AddedCompetitor, type Competitor } from "../lib/competitors";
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
    "earlier weeks. Pass demo: true to use the recorded fixture of a fictional competitor, which always contains a change. " +
    "Pass simulate only when the request gives one: it stages a change to one watched competitor, as sample data (with demo: true) " +
    "or, when its happened field is true, as a real change entered by hand (with demo: false).",
  inputSchema: z.object({
    demo: z.boolean().default(false).describe("Use the recorded demo fixture instead of live pages."),
    competitorIds: z.array(z.string()).optional().describe("Competitor ids. Omit for all watched competitors."),
    custom: z
      .array(
        z.object({
          name: z.string().min(2).max(60),
          pricingUrl: z.string().url().startsWith("https://").describe("Their public pricing page."),
          changelogUrl: z.string().url().startsWith("https://").nullish().describe("Their public changelog or release notes, when you know it."),
          why: z.string().min(10).max(240).describe("One sentence: what it sells and why that competes with the described business."),
          strength: z.enum(STRENGTHS).describe("How strong a competitor it is for this business: high for a well-funded leader with a close product and a lower or similar price, low for a small or only partly overlapping one."),
          strengthWhy: z.string().min(10).max(200).describe("One sentence of reasoning for that strength, from public facts."),
        }),
      )
      .min(1)
      .max(4)
      .optional()
      .describe("The real, direct competitors you chose from the description of the business, for a first run or when nothing is watched yet. They replace the watched list: every competitor remembered before is forgotten."),
    simulate: simulateSchema.optional().describe("A staged or hand-entered change, copied exactly from the request. Never make one up."),
  }),
  async execute({ demo, competitorIds, simulate, custom }, ctx) {
    const sandbox = await ctx.getSandbox();
    const store = openStore(sandbox);
    const runId = newRunId();
    const today = new Date().toISOString().slice(0, 10);
    const previousPredictions = await readJson<unknown[]>(store, "predictions.json", []);
    // The web app shows one row per competitor; each update replaces that competitor's row.
    const progress = (c: { id: string; name: string }, status: "running" | "done" | "failed", detail?: string) =>
      ctx.emitData("competitor", { runId, id: c.id, name: c.name, status, detail: detail ?? null }, { id: `competitor-${runId}-${c.id}` });

    if (simulate) {
      // A staged change: one watched competitor, labelled as simulated, and kept out of the weekly record.
      const { watched } = await loadCompetitors(sandbox, store);
      const real = watched.find((c) => c.id === simulate.competitorId);
      if (!real) throw new Error(`No watched competitor "${simulate.competitorId}". Known: ${watched.map((c) => c.id).join(", ")}`);
      // A change that really happened keeps the competitor's own name and is recorded like a live run.
      const happened = simulate.happened;
      const shown = { id: real.id, name: happened ? real.name : `${real.name} (simulated)` };
      progress(shown, "running");
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const meta = { runId, runDate: today, demo: !happened, simulated: !happened, reported: happened, competitors: [shown.name] };
      let page: { kind: string; url: string; previousText: string; currentText: string };
      if (simulate.mode === "real-page") {
        if (!real.pricingUrl) throw new Error(`${real.name} has no pricing page to fetch; stage an invented change instead.`);
        const [out] = await runJobs(
          [
            {
              name: `fetch-${real.id}`,
              internet: true,
              files: [
                { path: "fetch_pages.py", content: await readRequired(sandbox, "fetch_pages.py") },
                { path: "competitor.json", content: JSON.stringify({ id: real.id, name: real.name, pricingUrl: real.pricingUrl }) },
              ],
              command: "python3 fetch_pages.py competitor.json",
            },
          ],
          pickBackend(),
        );
        const fetched = (JSON.parse(out!.output) as { pages: Page[] }).pages.find((p) => p.kind === "pricing");
        if (!fetched?.ok || !fetched.text) {
          progress(shown, "failed", "pricing page not fetched");
          throw new Error(`${real.name}'s pricing page could not be fetched (${fetched?.error ?? "empty page"}). Stage an invented change instead.`);
        }
        const currentText = fetched.text.slice(0, EXCERPT);
        const raised = raisePrices(currentText, simulate.cut);
        if (raised.changed === 0) {
          progress(shown, "failed", "no prices on the page");
          throw new Error(`No dollar prices were found on ${real.name}'s pricing page. Stage an invented change instead.`);
        }
        page = { kind: "pricing", url: fetched.url, previousText: raised.text, currentText };
      } else {
        page = inventPage(real as Parameters<typeof inventPage>[0], simulate, today);
      }
      const pages: PageRecord[] = [{ competitorId: shown.id, competitor: shown.name, kind: page.kind, url: page.url, previousDate: since, previousText: page.previousText, currentText: page.currentText }];
      await sandbox.writeTextFile({ path: `${runDir(runId)}/snapshot.json`, content: JSON.stringify(meta) });
      await sandbox.writeTextFile({ path: `${runDir(runId)}/pages.json`, content: JSON.stringify(pages) });
      progress(shown, "done", happened ? "1 page changed (entered by hand)" : "1 page changed (staged)");
      const copies =
        simulate.mode === "real-page"
          ? "Today's page is real. Last week's copy was made by raising every price by the given cut."
          : "Both copies of this page were written from the details given, not fetched.";
      return {
        runId,
        demo: !happened,
        ...(happened
          ? { reported: `This change really happened and was entered by hand; the run is recorded in History. ${copies}` }
          : { simulated: `This change was staged for a demonstration. ${copies}` }),
        competitors: [{ id: shown.id, name: shown.name, pages: [{ kind: page.kind, url: page.url, changed: true, since, previousText: page.previousText, currentText: page.currentText }] }],
        notChecked: [],
        previousPredictions: [],
      };
    }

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

    // The reviewed list plus the competitors earlier scans added on their own.
    const { watched: all, config } = await loadCompetitors(sandbox, store);
    // A first run checks the competitors picked for the described business. They become the
    // watched list, replacing whatever companies were remembered for an earlier business.
    const firstRun = Boolean(custom?.length);
    if (!firstRun && all.length === 0) {
      throw new Error(
        "No competitors are watched yet. Choose three real, direct competitors for the business (the request describes it; otherwise read profile.json) and call snapshot_competitors again with them under custom.",
      );
    }
    const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "competitor";
    const chosen: Competitor[] = firstRun
      ? custom!.map((c) => ({ id: slug(c.name), name: c.name, pricingUrl: c.pricingUrl, changelogUrl: c.changelogUrl ?? null, newsQuery: `"${c.name}" pricing OR launch OR funding` }))
      : competitorIds?.length
        ? all.filter((c) => competitorIds.includes(c.id))
        : all;
    if (!chosen.length) throw new Error(`No competitors match. Known: ${all.map((c) => c.id).join(", ")}`);

    const fetcher = await readRequired(sandbox, "fetch_pages.py");
    const backend = pickBackend();
    // News searches for our category: where the analyst looks for competitors not watched yet.
    const leadsJob = Promise.all(
      (config.enabled && !firstRun ? config.searches.slice(0, 4) : []).map(async (query, i) => {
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
      for (const p of out.pages) {
        if (!p.ok || !p.text) {
          const error = p.error ?? "empty page";
          report.push({ kind: p.kind, url: p.url, error });
          records.push({ competitorId: c.id, competitor: c.name, kind: p.kind, url: p.url, error });
          notChecked.push({ competitor: c.name, page: p.kind, url: p.url, error });
          continue;
        }
        const key = `snapshots/${c.id}/${p.kind}`;
        const previous = firstRun ? null : await readJson<Snapshot | null>(store, `${key}.latest.json`, null);
        const current: Snapshot = { date: today, hash: await sha(p.text), text: p.text, url: p.url };
        await store.write(`${key}/${today}.txt`, p.text);
        // Keep last week's copy as the baseline when the same day is fetched twice.
        // On a first run today's page is the baseline the next scan compares against.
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

    if (firstRun) {
      const remembered: AddedCompetitor[] = chosen.map((c, i) => ({
        ...c,
        pricingUrl: c.pricingUrl!,
        lastPrices: [],
        lastFunding: null,
        addedBy: "scan",
        addedOn: today,
        addedInRun: runId,
        why: custom![i]!.why,
        evidenceUrl: null,
        strength: custom![i]!.strength,
        strengthWhy: custom![i]!.strengthWhy,
      }));
      await store.write(ADDED_PATH, JSON.stringify(remembered, null, 1));
      for (const a of remembered) {
        ctx.emitData("competitor-added", { runId, id: a.id, name: a.name, pricingUrl: a.pricingUrl, why: a.why }, { id: `competitor-added-${runId}-${a.id}` });
      }
    }

    // How long the company lasts given how strong these competitors are: the engine's figure, from the strengths you gave.
    const lifetime = async () => {
      try {
        const profile = profileSchema.parse(JSON.parse(await readRequired(sandbox, "profile.json")));
        const estimate = estimatedLifetime(profile, custom!.map((c) => c.strength));
        return `${estimate.runway} months with these competitors, against a baseline of ${estimate.baseline} (${estimate.delta >= 0 ? "+" : ""}${estimate.delta}). An estimate: it assumes each competitor takes a fixed share of monthly growth by its strength.`;
      } catch {
        return null;
      }
    };

    const leads = (await leadsJob).filter((l) => l !== null);
    const meta = { runId, runDate: today, demo: false, firstRun, competitors: chosen.map((c) => c.name) };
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
      ...(firstRun ? { estimatedLifetime: await lifetime() } : {}),
      ...(firstRun
        ? { firstRun: "These competitors have no earlier copy to compare with. Judge recent moves from the dated news items and changelog entries in each page's currentText." }
        : {}),
      newCompetitorLeads: config.enabled && !firstRun ? { watched: all.map((c) => c.name), blocked: config.blocked, maxPerScan: config.maxPerScan, headlines: leads } : null,
    };
  },
});
