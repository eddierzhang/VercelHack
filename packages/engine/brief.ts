// Puts one run's facts and engine results into the brief the web app renders.
import { diffWords } from "./diff.ts";
import {
  BRIEF_VERSION,
  briefSchema,
  type Baseline,
  type Brief,
  type Chain,
  type ChainResult,
  type Profile,
} from "./schemas.ts";

/** A page as the snapshot step saw it: this week's text and, when there is one, last week's. */
export type PageRecord = {
  competitorId: string;
  competitor: string;
  kind: string;
  url: string;
  previousDate?: string | null;
  previousText?: string;
  currentText?: string;
  error?: string;
};

type SignalInput = Omit<Brief["signals"][number], "page" | "source"> & { competitorId?: string; pageKind?: string };

export type BriefInput = {
  runId: string;
  runDate: string;
  demo: boolean;
  profile: Profile;
  chains: Chain[];
  baseline: Baseline;
  results: ChainResult[];
  signals: SignalInput[];
  predictions: Brief["predictions"];
  dismissed?: Brief["dismissed"];
  pages?: PageRecord[];
  previous?: Brief["previous"];
  scorecard?: Brief["scorecard"];
  question: string;
};

export function assembleBrief(input: BriefInput): Brief {
  const pages = input.pages ?? [];
  const competitors = [...new Set([...pages.map((p) => p.competitor), ...input.signals.map((s) => s.competitor)])];
  const used = new Set(input.results.map((r) => r.trigger));

  const signals = input.signals.map(({ competitorId, pageKind, ...signal }) => {
    const page = pages.find(
      (p) =>
        p.currentText !== undefined &&
        p.previousText !== undefined &&
        (p.competitorId === competitorId || p.competitor === signal.competitor) &&
        (pageKind === undefined || p.kind === pageKind),
    );
    return {
      ...signal,
      source: "public" as const,
      ...(page
        ? {
            page: {
              kind: page.kind,
              url: page.url,
              previousDate: page.previousDate ?? null,
              diff: diffWords(page.previousText!, page.currentText!),
            },
          }
        : {}),
    };
  });

  return briefSchema.parse({
    version: BRIEF_VERSION,
    meta: {
      runId: input.runId,
      runDate: input.runDate,
      startup: input.profile.name,
      competitors,
      demo: input.demo,
      sampleProfile: input.profile.sample === true,
    },
    profile: input.profile,
    // Only the chains this brief used, as they were when it was built.
    chains: input.chains.filter((c) => used.has(c.trigger)),
    baseline: input.baseline,
    baselineRunway: input.baseline.runway,
    previous: input.previous ?? null,
    signals,
    dismissed: input.dismissed ?? [],
    notChecked: pages
      .filter((p) => p.error !== undefined)
      .map((p) => ({ competitor: p.competitor, page: p.kind, url: p.url, error: p.error! })),
    predictions: input.predictions,
    results: input.results,
    scorecard: input.scorecard ?? [],
    question: input.question,
  });
}

/** The headline figure: the runway after the change that hurts most, or the baseline when nothing changed. */
export function headlineOf(brief: Pick<Brief, "signals" | "results" | "baselineRunway">) {
  const byId = new Map(brief.results.map((r) => [r.id, r]));
  const hits = brief.signals.flatMap((s) => (byId.has(s.id) ? [{ signal: s, result: byId.get(s.id)! }] : []));
  if (hits.length === 0) return { runway: brief.baselineRunway, worst: null };
  const worst = hits.reduce((a, b) => (b.result.runwayDelta < a.result.runwayDelta ? b : a));
  return { runway: worst.result.runwayAfter, worst };
}
