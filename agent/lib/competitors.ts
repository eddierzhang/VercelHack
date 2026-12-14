// The watched competitors: the reviewed list in competitors.json, plus the ones scans have
// added on their own, which live in durable storage (the deployed workspace is read-only).
import { readJson, type Store } from "./store";
import { readRequired } from "./workspace";

export type Competitor = { id: string; name: string; pricingUrl?: string | null; changelogUrl?: string | null; newsQuery?: string };
export type AddedCompetitor = Competitor & {
  pricingUrl: string;
  lastPrices: never[];
  lastFunding: null;
  addedBy: "scan";
  addedOn: string;
  addedInRun: string;
  why: string;
  evidenceUrl: string | null;
  /** How strong a competitor it is for this business, as the agent judged it, and why. */
  strength?: "low" | "medium" | "high";
  strengthWhy?: string;
};
export type AutoAdd = { enabled: boolean; maxPerScan: number; maxTotal: number; keywords: string[]; searches: string[]; blocked: string[] };

export const ADDED_PATH = "competitors.added.json";
const OFF: AutoAdd = { enabled: false, maxPerScan: 0, maxTotal: 0, keywords: [], searches: [], blocked: [] };

type TextSandbox = Parameters<typeof readRequired>[0];

/** "https://www.Otter.ai/pricing" → "otter.ai"; null when it is not a web address. */
export function hostOf(url: string | null | undefined): string | null {
  try {
    return new URL(url ?? "").hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isBlocked(c: { name: string; pricingUrl?: string | null }, blocked: string[]): boolean {
  const host = hostOf(c.pricingUrl);
  return blocked.some((b) => {
    const entry = b.trim().toLowerCase().replace(/^www\./, "");
    return entry !== "" && (entry === c.name.trim().toLowerCase() || (host !== null && (host === entry || host.endsWith(`.${entry}`))));
  });
}

export async function loadCompetitors(sandbox: TextSandbox, store: Store) {
  const file = JSON.parse(await readRequired(sandbox, "competitors.json")) as { competitors: Competitor[]; autoAdd?: Partial<AutoAdd> };
  const config: AutoAdd = { ...OFF, ...file.autoAdd };
  const reviewed = file.competitors;
  const reviewedIds = new Set(reviewed.map((c) => c.id));
  // The reviewed list wins on a clash, and a blocked entry drops an automatic addition.
  const added = (await readJson<AddedCompetitor[]>(store, ADDED_PATH, [])).filter(
    (c) => !reviewedIds.has(c.id) && !isBlocked(c, config.blocked),
  );
  return { reviewed, added, watched: [...reviewed, ...added], config };
}
