// The only module that reads Vercel Blob. Server-only: the token never reaches the browser.
import "server-only";

import { cacheLife } from "next/cache";
import sampleBrief from "@/data/sample-brief.json";
import { briefIndexSchema, briefSchema, type Brief, type BriefIndexEntry } from "@engine/schemas";

export const SAMPLE_RUN_ID = "sample";
const RUN_ID = /^[0-9]{8}-[0-9]{6}$/;

export const hasStore = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

// One check per server instance; the marker file makes it one reset per deployment.
let deploymentChecked: Promise<void> | null = null;

/**
 * Each new production deployment starts with an empty History: the first request a deployment
 * serves archives and clears what earlier deployments saved (see resetMemory). A marker file
 * named after the deployment, which can be created only once, keeps every later request and
 * every other server instance from doing it again. Among preview deployments only the branches
 * in RESET_PREVIEW_BRANCHES reset: every branch's previews share this one store, so a push to
 * any other branch must not wipe it.
 */
const RESET_PREVIEW_BRANCHES = ["startup-numbers"];

function freshDeployment(): Promise<void> {
  const id = process.env.VERCEL_DEPLOYMENT_ID;
  const resets =
    process.env.VERCEL_ENV === "production" ||
    (process.env.VERCEL_ENV === "preview" && RESET_PREVIEW_BRANCHES.includes(process.env.VERCEL_GIT_COMMIT_REF ?? ""));
  if (!id || !resets || !hasStore()) return Promise.resolve();
  deploymentChecked ??= (async () => {
    try {
      const { put } = await import("@vercel/blob");
      // Fails when the marker exists: this deployment has already been reset.
      await put(`radar-meta/deployed-${id}`, new Date().toISOString(), { access: "private", addRandomSuffix: false, allowOverwrite: false });
    } catch {
      return;
    }
    try {
      const { archived, to } = await resetMemory();
      console.log(`New deployment ${id}: archived ${archived} stored files${to ? ` to ${to}` : ""}`);
    } catch (error) {
      console.error("New deployment: clearing stored memory failed", error);
    }
  })();
  return deploymentChecked;
}

async function readText(path: string): Promise<string | null> {
  if (!hasStore()) return null;
  await freshDeployment();
  const { get } = await import("@vercel/blob");
  const found = await get(`radar/${path}`, { access: "private", useCache: false }).catch(() => null);
  return found ? await new Response(found.stream).text() : null;
}

export type LoadedBrief = { ok: true; brief: Brief } | { ok: false; problem: string };

function parseBrief(text: string): LoadedBrief {
  try {
    const parsed = briefSchema.safeParse(JSON.parse(text));
    if (parsed.success) return { ok: true, brief: parsed.data };
    const issue = parsed.error.issues[0];
    return { ok: false, problem: `${issue?.path.join(".") || "brief"}: ${issue?.message ?? "not in the expected shape"}` };
  } catch {
    return { ok: false, problem: "the saved brief is not valid JSON" };
  }
}

// A published brief never changes, so it is cached for good once found.
// A miss throws, because errors are not cached and the brief may be published later.
async function readPublished(runId: string): Promise<string> {
  "use cache";
  cacheLife("max");
  const text = await readText(`briefs/${runId}.json`);
  if (text === null) throw new Error("not published");
  return text;
}

/** null when there is no such published brief. */
export async function loadBrief(runId: string): Promise<LoadedBrief | null> {
  if (runId === SAMPLE_RUN_ID) return parseBrief(JSON.stringify(sampleBrief));
  if (!RUN_ID.test(runId)) return null;
  const text = await readPublished(runId).catch(() => null);
  return text === null ? null : parseBrief(text);
}

export function parseDraft(value: unknown): LoadedBrief {
  return parseBrief(JSON.stringify(value));
}

export async function loadBriefHtml(runId: string): Promise<string | null> {
  return RUN_ID.test(runId) ? await readText(`briefs/${runId}.html`) : null;
}

/** Published briefs, newest first. Never cached. */
export async function loadIndex(): Promise<BriefIndexEntry[]> {
  const text = await readText("briefs/index.json");
  if (text === null) return [];
  try {
    return briefIndexSchema.parse(JSON.parse(text)).sort((a, b) => b.runId.localeCompare(a.runId));
  } catch {
    return [];
  }
}

export type AddedCompetitor = { id: string; name: string; pricingUrl: string; addedOn: string; why: string; evidenceUrl: string | null; strength?: "low" | "medium" | "high"; strengthWhy?: string };

/** Competitors that scans added on their own, newest first. Never cached. */
export async function loadAddedCompetitors(): Promise<AddedCompetitor[]> {
  const text = await readText("competitors.added.json");
  try {
    const list = text === null ? [] : (JSON.parse(text) as AddedCompetitor[]);
    return list
      .filter((c) => typeof c?.id === "string" && typeof c?.name === "string" && /^https:\/\//.test(String(c?.pricingUrl)))
      .sort((a, b) => String(b.addedOn).localeCompare(String(a.addedOn)));
  } catch {
    return [];
  }
}

export type LatestScan = { runId: string; at: string; changes: number; baselineRunway: number };

/** The most recent live scan, whether or not it published a brief. Never cached. */
export async function loadLatestScan(): Promise<LatestScan | null> {
  const text = await readText("scans/latest.json");
  try {
    const scan = text === null ? null : (JSON.parse(text) as LatestScan);
    return scan && RUN_ID.test(String(scan.runId)) && !Number.isNaN(Date.parse(scan.at)) ? scan : null;
  } catch {
    return null;
  }
}

export type StoredPrediction = { id: string; competitor: string; prediction: string; madeOn: string; status: string };

export async function loadPredictions(): Promise<StoredPrediction[]> {
  const text = await readText("predictions.json");
  try {
    return text === null ? [] : (JSON.parse(text) as StoredPrediction[]);
  } catch {
    return [];
  }
}

/**
 * A fresh start: everything the radar remembers (published briefs and History, competitors that
 * scans added, predictions, recorded signals, the last-scan marker) is moved out of the way, so
 * the next visitor starts from nothing. Nothing is destroyed: each file is first copied under
 * radar-archive/<time>/. Page snapshots stay, because without last week's copy of a page the
 * next live scan has nothing to compare with and reports no changes.
 */
export async function resetMemory(): Promise<{ archived: number; to: string | null }> {
  if (!hasStore()) return { archived: 0, to: null };
  const { copy, del, list } = await import("@vercel/blob");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
  const to = `radar-archive/${stamp}/`;
  const paths: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "radar/", cursor, limit: 1000 });
    for (const blob of page.blobs) if (!blob.pathname.startsWith("radar/snapshots/")) paths.push(blob.pathname);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  let archived = 0;
  for (let i = 0; i < paths.length; i += 10) {
    const batch = paths.slice(i, i + 10);
    // A file is deleted only after its copy succeeded.
    const done = await Promise.all(
      batch.map((path) =>
        copy(path, to + path.slice("radar/".length), { access: "private", addRandomSuffix: false, allowOverwrite: true }).then(
          () => path,
          (error) => (console.error("resetMemory: could not archive", path, error), null),
        ),
      ),
    );
    const copied = done.filter((path): path is string => path !== null);
    if (copied.length) await del(copied);
    archived += copied.length;
  }
  return { archived, to: archived ? to : null };
}
