// What differs between one brief and the brief before it, in words, for the History table.
import type { Profile } from "@engine/schemas";
import { pct, usd } from "./format.ts";

const FIELDS: { key: keyof Profile; label: string; show: (n: number) => string }[] = [
  { key: "cash", label: "cash", show: usd },
  { key: "mrr", label: "monthly revenue", show: usd },
  { key: "netBurn", label: "net burn", show: (n) => `${usd(n)} a month` },
  { key: "monthlyGrowth", label: "monthly growth", show: pct },
  { key: "monthlyChurn", label: "monthly churn", show: pct },
  { key: "grossMargin", label: "gross margin", show: pct },
  { key: "inferenceShare", label: "inference share of revenue", show: pct },
  { key: "opexGrowth", label: "cost growth", show: pct },
];

/** Each company number that differs between two briefs, as "net burn $310k a month → $120k a month". */
export function profileChanges(before: Profile, after: Profile): string[] {
  const out: string[] = [];
  if (before.name !== after.name) out.push(`company ${before.name} → ${after.name}`);
  for (const { key, label, show } of FIELDS) {
    const a = (before[key] as number | undefined) ?? 0;
    const b = (after[key] as number | undefined) ?? 0;
    if (Math.abs(a - b) > 1e-9) out.push(`${label} ${show(a)} → ${show(b)}`);
  }
  return out;
}
