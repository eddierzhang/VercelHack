// Turns what someone typed into the "Your numbers" form into a company profile, or says what is wrong.
import type { Profile } from "@engine/schemas";

export const COMPANY_FIELDS = [
  { name: "mrr", label: "Monthly recurring revenue", unit: "usd", help: "What customers pay you each month." },
  { name: "cash", label: "Cash in the bank", unit: "usd", help: "What you could spend today." },
  { name: "netBurn", label: "Net burn a month", unit: "usd", help: "How much your cash falls in a month. Use a negative number if it grows." },
  { name: "monthlyGrowth", label: "Monthly growth", unit: "pct", help: "New revenue each month, before churn." },
  { name: "monthlyChurn", label: "Monthly churn", unit: "pct", help: "Revenue lost each month." },
  { name: "grossMargin", label: "Gross margin", unit: "pct", help: "Revenue left after the cost of serving customers." },
  { name: "inferenceShare", label: "Inference, share of revenue", unit: "pct", help: "Model costs as a share of revenue." },
  { name: "opexGrowth", label: "Operating cost growth a month", unit: "pct", help: "How fast your other costs grow." },
] as const satisfies readonly { name: keyof Profile; label: string; unit: "usd" | "pct"; help: string }[];

type FieldName = (typeof COMPANY_FIELDS)[number]["name"];
export type CompanyResult = { ok: true; profile: Profile } | { ok: false; error: string };

const LIMITS: Record<FieldName, { min: number; max: number; above?: boolean }> = {
  mrr: { min: 0, max: 1e12, above: true },
  cash: { min: 0, max: 1e12, above: true },
  netBurn: { min: -1e12, max: 1e12 },
  monthlyGrowth: { min: 0, max: 100 },
  monthlyChurn: { min: 0, max: 100 },
  grossMargin: { min: 0, max: 100 },
  inferenceShare: { min: 0, max: 100 },
  opexGrowth: { min: 0, max: 100 },
};

/** The form shows percentages as whole numbers (8 for 8%) and stores them as fractions (0.08). */
export function formValue(profile: Profile, name: FieldName, unit: "usd" | "pct"): string {
  const value = profile[name] ?? 0;
  return unit === "pct" ? String(Math.round(value * 1e6) / 1e4) : String(value);
}

export function parseCompany(get: (name: string) => string): CompanyResult {
  const name = get("name").trim();
  if (!name) return { ok: false, error: "Give your company a name." };
  if (name.length > 80) return { ok: false, error: "Keep the company name under 80 characters." };

  const numbers = {} as Record<FieldName, number>;
  for (const field of COMPANY_FIELDS) {
    const raw = get(field.name).replace(/[$,%\s]/g, "");
    const value = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(value)) return { ok: false, error: `${field.label} needs a number.` };
    const limit = LIMITS[field.name];
    if (value < limit.min || value > limit.max || (limit.above && value === limit.min)) {
      const range = field.unit === "pct" ? "between 0 and 100" : limit.above ? "above zero" : "a realistic amount";
      return { ok: false, error: `${field.label} must be ${range}.` };
    }
    numbers[field.name] = field.unit === "pct" ? value / 100 : value;
  }
  const description = get("description").trim().slice(0, 300);
  return { ok: true, profile: { name, ...(description ? { description } : {}), sample: false, ...numbers } };
}
