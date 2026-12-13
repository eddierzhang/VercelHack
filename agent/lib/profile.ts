import { z } from "zod";

// A startup profile typed in for a one-off run. MRR, burn and cash are required;
// the rest fall back to stated defaults that the brief labels as assumed.
export const profileSchema = z.object({
  name: z.string().min(1),
  url: z.string().optional(),
  mrr: z.number().positive().describe("Monthly recurring revenue, USD."),
  netBurn: z.number().describe("Net burn per month, USD (positive = losing money)."),
  cash: z.number().positive().describe("Cash in the bank, USD."),
  monthlyGrowth: z.number().optional().describe("Gross new MRR growth per month, as a fraction (0.08 = 8%)."),
  monthlyChurn: z.number().optional().describe("MRR churn per month, as a fraction."),
  grossMargin: z.number().optional().describe("Gross margin, as a fraction."),
  inferenceShare: z.number().optional().describe("Inference cost as a share of revenue."),
  opexGrowth: z.number().optional().describe("Monthly growth of operating costs, as a fraction."),
  pricePerSeat: z.number().optional().describe("Our main plan's price per seat per month, USD."),
});

export type ProfileInput = z.infer<typeof profileSchema>;

export const PROFILE_DEFAULTS = {
  monthlyGrowth: 0.05,
  monthlyChurn: 0.02,
  grossMargin: 0.6,
  inferenceShare: 0.25,
  opexGrowth: 0.02,
} as const;

export function fillProfile(input: ProfileInput) {
  const sources: Record<string, "provided" | "assumed"> = {};
  const profile: Record<string, unknown> = { ...input };
  for (const key of Object.keys(input)) sources[key] = "provided";
  for (const [key, value] of Object.entries(PROFILE_DEFAULTS)) {
    if (profile[key] === undefined) {
      profile[key] = value;
      sources[key] = "assumed";
    }
  }
  return { profile, sources };
}
