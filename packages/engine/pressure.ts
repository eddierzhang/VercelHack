// An estimate of how long the company lasts given how strong its competitors are.
// The strength of each competitor is a judgement (the agent's, with a stated reason); the
// arithmetic is the same projection as every other runway figure.
import { baselineOf, projectFull } from "./engine.ts";
import type { Profile } from "./schemas.ts";

export const STRENGTHS = ["low", "medium", "high"] as const;
export type Strength = (typeof STRENGTHS)[number];

/** Assumed loss of monthly growth, in points, from one competitor of each strength. Assumptions, not research. */
export const GROWTH_DRAG: Record<Strength, number> = { low: 0.0025, medium: 0.0075, high: 0.015 };

export function estimatedLifetime(profile: Profile, strengths: readonly Strength[]) {
  const baseline = baselineOf(profile).runway;
  // Competitors cannot take more growth than there is.
  const drag = Math.min(profile.monthlyGrowth, strengths.reduce((sum, s) => sum + GROWTH_DRAG[s], 0));
  const run = projectFull(profile, drag > 0 ? [{ type: "growth", value: -drag, from: 0, months: 36 }] : []);
  return { runway: run.runway, baseline, delta: Math.round((run.runway - baseline) * 10) / 10, drag, cash: run.cash };
}
