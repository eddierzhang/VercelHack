import { defineTool } from "eve/tools";
import { z } from "zod";

import { ADDED_PATH, hostOf, isBlocked, loadCompetitors, type AddedCompetitor } from "../lib/competitors";
import { pickBackend, runJobs } from "../lib/fanout";
import { openStore, readJson } from "../lib/store";
import { readRequired, runDir } from "../lib/workspace";

type Page = { kind: string; url: string; ok: boolean; text?: string; error?: string };

const PRICE = /[$€£]\s?\d|\b\d+(\.\d+)?\s?(usd|eur|gbp)\b|\bper (user|seat|month)\b|\/\s?(mo|month|user|seat)\b/i;

/** A public https address on a real domain: nothing local, internal or numeric. */
function publicHttps(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "the pricing page address is not a valid URL";
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:") return "the pricing page must be an https address";
  if (parsed.username || parsed.password || parsed.port) return "the pricing page address must be a plain public URL";
  if (!host.includes(".") || /^[0-9.]+$/.test(host) || host.includes(":") || /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid)$/.test(host)) {
    return "the pricing page must be on a public domain";
  }
  return null;
}

async function sha(text: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export default defineTool({
  description:
    "Add newly found competitors to the watched list, without review. Call it once per live run, after " +
    "snapshot_competitors, with companies that sell a product similar to ours and are not watched yet. Each " +
    "candidate is checked before it is added: its pricing page must load from a public https address, show a price, " +
    "and mention our product category. Candidates that fail are returned under rejected with the reason. Added " +
    "competitors are fetched from the next scan on; this scan saves their pricing page as the baseline.",
  inputSchema: z.object({
    runId: z.string().describe("The run id from snapshot_competitors."),
    candidates: z
      .array(
        z.object({
          name: z.string().min(2).max(60).describe("The company or product name."),
          pricingUrl: z.string().describe("Its public pricing page, https."),
          why: z.string().min(10).max(240).describe("One sentence: what it sells and why that competes with our product."),
          evidenceUrl: z.string().optional().describe("A public page or news item that shows it competes with us."),
        }),
      )
      .max(5),
  }),
  async execute({ runId, candidates }, ctx) {
    const sandbox = await ctx.getSandbox();
    const store = openStore(sandbox);
    const run = JSON.parse(await readRequired(sandbox, `${runDir(runId)}/snapshot.json`)) as { demo?: boolean };
    const rejected: { name: string; reason: string }[] = [];
    if (run.demo) return { added: [], rejected: candidates.map((c) => ({ name: c.name, reason: "sample runs never change the watched list" })) };

    const { watched, added: alreadyAdded, config } = await loadCompetitors(sandbox, store);
    if (!config.enabled) return { added: [], rejected: candidates.map((c) => ({ name: c.name, reason: "automatic additions are switched off in competitors.json" })) };

    const today = new Date().toISOString().slice(0, 10);
    const addedThisRun = alreadyAdded.filter((c) => c.addedInRun === runId).length;
    let room = Math.min(config.maxPerScan - addedThisRun, config.maxTotal - alreadyAdded.length);
    const names = new Set(watched.map((c) => c.name.trim().toLowerCase()));
    const hosts = new Set(watched.map((c) => hostOf(c.pricingUrl)).filter((h) => h !== null));
    const ids = new Set(watched.map((c) => c.id));

    // Cheap checks first, so only plausible candidates cost a sandbox.
    const toFetch: { candidate: (typeof candidates)[number]; id: string; host: string }[] = [];
    for (const candidate of candidates) {
      const name = candidate.name.trim();
      const problem = publicHttps(candidate.pricingUrl);
      const host = hostOf(candidate.pricingUrl);
      if (problem || host === null) rejected.push({ name, reason: problem ?? "the pricing page address is not a valid URL" });
      else if (names.has(name.toLowerCase()) || hosts.has(host)) rejected.push({ name, reason: "already watched" });
      else if (isBlocked({ name, pricingUrl: candidate.pricingUrl }, config.blocked)) rejected.push({ name, reason: "on the blocked list in competitors.json" });
      else if (room <= 0) rejected.push({ name, reason: `the limit is ${config.maxPerScan} new competitors per scan and ${config.maxTotal} in total` });
      else {
        let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || host.replace(/[^a-z0-9]+/g, "-");
        while (ids.has(id)) id += "-2";
        ids.add(id);
        names.add(name.toLowerCase());
        hosts.add(host);
        room--;
        toFetch.push({ candidate, id, host });
      }
    }

    const fetcher = await readRequired(sandbox, "fetch_pages.py");
    const backend = pickBackend();
    const added: AddedCompetitor[] = [];
    await Promise.all(
      toFetch.map(async ({ candidate, id }) => {
        const name = candidate.name.trim();
        let page: Page | undefined;
        try {
          const [out] = await runJobs(
            [
              {
                name: `verify-${id}`,
                internet: true,
                files: [
                  { path: "fetch_pages.py", content: fetcher },
                  { path: "competitor.json", content: JSON.stringify({ id, name, pricingUrl: candidate.pricingUrl }) },
                ],
                command: "python3 fetch_pages.py competitor.json",
              },
            ],
            backend,
          );
          page = (JSON.parse(out!.output) as { pages: Page[] }).pages.find((p) => p.kind === "pricing");
        } catch (error) {
          rejected.push({ name, reason: `its pricing page could not be fetched: ${error instanceof Error ? error.message.slice(0, 160) : "fetch failed"}` });
          return;
        }
        const text = page?.ok ? (page.text ?? "") : "";
        if (!page?.ok || text.length < 200) return void rejected.push({ name, reason: `its pricing page did not load as readable text${page?.error ? `: ${page.error.slice(0, 160)}` : ""}` });
        if (!PRICE.test(text)) return void rejected.push({ name, reason: "no price was found on its pricing page" });
        const lower = text.toLowerCase();
        if (config.keywords.length > 0 && !config.keywords.some((k) => lower.includes(k.toLowerCase()))) {
          return void rejected.push({ name, reason: `its pricing page does not mention our category (${config.keywords.join(", ")})` });
        }
        const evidence = candidate.evidenceUrl && publicHttps(candidate.evidenceUrl) === null ? candidate.evidenceUrl : null;
        added.push({
          id,
          name,
          pricingUrl: candidate.pricingUrl,
          changelogUrl: null,
          newsQuery: `"${name.replaceAll('"', "")}"`,
          lastPrices: [],
          lastFunding: null,
          addedBy: "scan",
          addedOn: today,
          addedInRun: runId,
          why: candidate.why,
          evidenceUrl: evidence,
        });
        // Today's page is the baseline the next scan compares against.
        const snapshot = { date: today, hash: await sha(text), text, url: page.url };
        await store.write(`snapshots/${id}/pricing/${today}.txt`, text);
        await store.write(`snapshots/${id}/pricing.latest.json`, JSON.stringify(snapshot));
      }),
    );

    if (added.length > 0) {
      // Read again just before writing: keep everything already saved, including blocked entries' history.
      const saved = await readJson<AddedCompetitor[]>(store, ADDED_PATH, []);
      const fresh = added.filter((a) => !saved.some((s) => s.id === a.id));
      await store.write(ADDED_PATH, JSON.stringify([...saved, ...fresh], null, 1));
      for (const a of fresh) {
        ctx.emitData("competitor-added", { runId, id: a.id, name: a.name, pricingUrl: a.pricingUrl, why: a.why }, { id: `competitor-added-${runId}-${a.id}` });
      }
    }
    return {
      added: added.map(({ id, name, pricingUrl, why }) => ({ id, name, pricingUrl, why })),
      rejected,
      kept: store.kind === "blob" ? "saved; watched from the next scan" : "no Blob store is connected, so this addition lasts only as long as this workspace",
    };
  },
});
