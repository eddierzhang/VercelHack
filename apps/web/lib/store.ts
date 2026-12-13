// The only module that reads Vercel Blob. Server-only: the token never reaches the browser.
import "server-only";

import { cacheLife } from "next/cache";
import sampleBrief from "@/data/sample-brief.json";
import { briefIndexSchema, briefSchema, type Brief, type BriefIndexEntry } from "@engine/schemas";

export const SAMPLE_RUN_ID = "sample";
const RUN_ID = /^[0-9]{8}-[0-9]{6}$/;

export const hasStore = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

async function readText(path: string): Promise<string | null> {
  if (!hasStore()) return null;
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

export type AddedCompetitor = { id: string; name: string; pricingUrl: string; addedOn: string; why: string; evidenceUrl: string | null };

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
