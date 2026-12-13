// Shapes of the four workspace files and of the brief, checked wherever data crosses a boundary.
import { z } from "zod";

export const BRIEF_VERSION = 2;

const expr = z.union([z.string(), z.number()]);

export const profileSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  /** True while the numbers are the fictional sample company's. */
  sample: z.boolean().optional(),
  mrr: z.number(),
  monthlyGrowth: z.number(),
  monthlyChurn: z.number(),
  grossMargin: z.number(),
  inferenceShare: z.number(),
  netBurn: z.number(),
  opexGrowth: z.number().optional(),
  cash: z.number(),
});
export type Profile = z.infer<typeof profileSchema>;

export const effectTypes = ["growth", "newDealPrice", "churn", "margin", "opex", "price"] as const;

export const assumptionSchema = z.object({
  name: z.string(),
  default: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
  /** Our own choice (how much of a cut we match), not an uncertainty. */
  decision: z.boolean().optional(),
  why: z.string(),
});
export type Assumption = z.infer<typeof assumptionSchema>;

export const chainSchema = z.object({
  trigger: z.string(),
  name: z.string(),
  params: z.array(z.object({ name: z.string(), why: z.string().optional(), example: z.number().optional(), default: z.number().optional() })).default([]),
  assumptions: z.array(assumptionSchema).default([]),
  derive: z.array(z.object({ name: z.string(), value: expr })).default([]),
  effects: z
    .array(z.object({ type: z.enum(effectTypes), value: expr, fromMonth: expr.optional(), months: expr.optional() }))
    .default([]),
  steps: z.array(z.string()).default([]),
});
export type Chain = z.infer<typeof chainSchema>;

export const chainsFileSchema = z.object({ chains: z.array(chainSchema) });

const sourceLabel = z.enum(["public", "assumed"]);

export const competitorSchema = z.object({
  id: z.string(),
  name: z.string(),
  pricingUrl: z.string().nullable().optional(),
  changelogUrl: z.string().nullable().optional(),
  newsQuery: z.string().optional(),
  lastPrices: z
    .array(z.object({ plan: z.string(), pricePerSeat: z.number(), period: z.string().optional(), source: sourceLabel, url: z.string().optional() }))
    .default([]),
  lastFunding: z.unknown().optional(),
});
export type Competitor = z.infer<typeof competitorSchema>;

export const competitorsFileSchema = z.object({ competitors: z.array(competitorSchema) });

/** One run of a chain, as runway.py (and the TypeScript port) return it. */
export const resultSchema = z.object({
  id: z.string(),
  trigger: z.string(),
  chainName: z.string(),
  label: z.string().optional(),
  steps: z.array(z.string()),
  runwayBefore: z.number(),
  runwayAfter: z.number(),
  runwayDelta: z.number(),
  runwayRange: z.tuple([z.number(), z.number()]),
  breakevenMonth: z.number().nullable(),
  cashShort: z.number().nullable(),
  cash: z.array(z.number()),
  growthBefore: z.number(),
  growthAfter: z.number(),
  params: z.record(z.string(), z.number()),
  derived: z.record(z.string(), z.number()),
  assumptions: z.array(
    z.object({
      name: z.string(),
      value: z.number(),
      default: z.number(),
      why: z.string(),
      min: z.number().optional(),
      max: z.number().optional(),
      decision: z.boolean().optional(),
    }),
  ),
});
export type ChainResult = z.infer<typeof resultSchema>;

export const baselineSchema = z.object({
  runway: z.number(),
  breakevenMonth: z.number().nullable(),
  cashShort: z.number().nullable(),
  cash: z.array(z.number()),
});
export type Baseline = z.infer<typeof baselineSchema>;

/** A stretch of page text: unchanged, removed since last week, or added this week. */
export const diffSegmentSchema = z.object({ op: z.enum(["same", "removed", "added"]), text: z.string() });
export type DiffSegment = z.infer<typeof diffSegmentSchema>;

const chainInput = { trigger: z.string(), params: z.record(z.string(), z.number()).default({}) };

export const signalSchema = z.object({
  id: z.string(),
  competitor: z.string(),
  type: z.enum(["price", "launch", "funding"]),
  change: z.string(),
  date: z.string(),
  sourceUrl: z.string(),
  source: z.literal("public").default("public"),
  ...chainInput,
  /** The page this change was read from, when the run kept its before and after text. */
  page: z
    .object({
      kind: z.string(),
      url: z.string(),
      previousDate: z.string().nullable(),
      diff: z.array(diffSegmentSchema),
    })
    .optional(),
});
export type Signal = z.infer<typeof signalSchema>;

export const predictionSchema = z.object({
  id: z.string(),
  competitor: z.string(),
  prediction: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
  confidenceWhy: z.string(),
  evidence: z.array(z.object({ text: z.string(), url: z.string() })),
  whatWouldChangeMind: z.string(),
  ...chainInput,
});
export type Prediction = z.infer<typeof predictionSchema>;

export const scorecardEntrySchema = z.object({
  id: z.string().optional(),
  competitor: z.string(),
  prediction: z.string(),
  madeOn: z.string(),
  status: z.string(),
});

export const briefSchema = z.object({
  version: z.literal(BRIEF_VERSION),
  meta: z.object({
    runId: z.string(),
    runDate: z.string(),
    startup: z.string(),
    competitors: z.array(z.string()),
    /** Built from the recorded sample competitor. */
    demo: z.boolean(),
    /** The company profile itself is sample data. */
    sampleProfile: z.boolean(),
  }),
  /** The inputs the numbers came from, so the browser can rerun them. */
  profile: profileSchema,
  chains: z.array(chainSchema),
  baseline: baselineSchema,
  baselineRunway: z.number(),
  /** Last week's published headline, when there is one to compare with. */
  previous: z.object({ runId: z.string(), runDate: z.string(), runway: z.number() }).nullable(),
  signals: z.array(signalSchema),
  /** Differences the analyst looked at and set aside, each with its reason. */
  dismissed: z.array(z.object({ competitor: z.string(), page: z.string(), reason: z.string() })).default([]),
  /** Pages that could not be fetched this week. */
  notChecked: z.array(z.object({ competitor: z.string(), page: z.string(), url: z.string().optional(), error: z.string() })).default([]),
  predictions: z.array(predictionSchema),
  results: z.array(resultSchema),
  scorecard: z.array(scorecardEntrySchema).default([]),
  question: z.string(),
});
export type Brief = z.infer<typeof briefSchema>;

/** One line per published brief, newest first, for Home and History. */
export const briefIndexEntrySchema = z.object({
  runId: z.string(),
  runDate: z.string(),
  runway: z.number(),
  baselineRunway: z.number(),
  changes: z.number(),
  demo: z.boolean(),
  headline: z.string(),
  approval: z.object({ where: z.enum(["web", "board"]), note: z.string().optional(), at: z.string() }).optional(),
});
export type BriefIndexEntry = z.infer<typeof briefIndexEntrySchema>;
export const briefIndexSchema = z.array(briefIndexEntrySchema);
