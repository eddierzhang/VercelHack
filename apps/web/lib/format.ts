// The one place numbers and dates are turned into words.

const trim = (n: number, digits = 1) => String(Number(n.toFixed(digits)));

/** "13.5 months", "1 month" */
export function months(n: number): string {
  const text = trim(n);
  return `${text} ${text === "1" ? "month" : "months"}`;
}

/** { number: "12.3", unit: "months" }: for a figure shown large with its unit beside it. */
export function monthsParts(n: number): { number: string; unit: string } {
  const number = trim(n);
  return { number, unit: number === "1" ? "month" : "months" };
}

/** "12.3 months (11.9 to 12.6)". The range is left out when it is a single value. */
export function monthsRange(n: number, range: readonly [number, number]): string {
  if (trim(range[0]) === trim(range[1])) return months(n);
  return `${months(n)} (${trim(range[0])} to ${trim(range[1])})`;
}

/** "down 1.2 months", "up 0.6 months", "no change" */
export function monthsChange(delta: number): string {
  if (Math.abs(delta) < 0.05) return "no change";
  return `${delta < 0 ? "down" : "up"} ${months(Math.abs(delta))}`;
}

/** "−1.2 mo", "+0.6 mo", "±0 mo": for table cells. */
export function monthsSigned(delta: number): string {
  if (Math.abs(delta) < 0.05) return "±0 mo";
  return `${delta < 0 ? "−" : "+"}${trim(Math.abs(delta))} mo`;
}

/** "$4.2M", "$310k", "$950" */
export function usd(n: number): string {
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${trim(abs / 1_000_000, 2)}M`;
  if (abs >= 1_000) return `${sign}$${trim(abs / 1_000, 0)}k`;
  return `${sign}$${trim(abs, 0)}`;
}

/** A fraction as a percentage: 0.065 → "6.5%" */
export function pct(fraction: number): string {
  return `${trim(fraction * 100)}%`;
}

/** A change in a rate, in points: -0.015 → "down 1.5 points" */
export function points(delta: number): string {
  const size = trim(Math.abs(delta) * 100);
  if (size === "0") return "no change";
  return `${delta < 0 ? "down" : "up"} ${size} ${size === "1" ? "point" : "points"}`;
}

/** "8% to 6.5%, down 1.5 points" */
export function rateChange(before: number, after: number): string {
  if (pct(before) === pct(after)) return `${pct(after)}, no change`;
  return `${pct(before)} to ${pct(after)}, ${points(after - before)}`;
}

/** "Dec 13, 2026" from "2026-12-13" */
export function date(iso: string): string {
  const parsed = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "in month 29" or "not within 36 months" */
export function breakeven(month: number | null, horizon = 36): string {
  return month === null ? `not within ${horizon} months` : month === 0 ? "already there" : `in month ${month}`;
}

/** An assumption's value, by what it measures. */
export function assumptionValue(name: string, value: number): string {
  if (/month/i.test(name)) return months(value);
  if (/hit|pertenpct/i.test(name)) return `${trim(Math.abs(value) * 100)} ${trim(Math.abs(value) * 100) === "1" ? "point" : "points"}${value < 0 ? " lower" : value > 0 ? " higher" : ""}`;
  return pct(value);
}

/** "matchShare" → "Match share" */
export function label(name: string): string {
  const spaced = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** "1m 05s", "12s" */
/** A run id ("20261213-224515", UTC) as a moment in time; null when it is not one. */
export function runMoment(runId: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(runId);
  if (!m) return null;
  const parsed = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** "Dec 13, 2026 at 10:45 PM UTC". Pass null to use the reader's own time zone (in the browser only). */
export function dateTime(when: Date, zone: string | null = "UTC"): string {
  const timeZone = zone ?? undefined;
  const day = when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
  const time = when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone, timeZoneName: "short" });
  return `${day} at ${time}`;
}

/** "just now", "3 hours ago", "yesterday", "5 days ago" */
export function ago(when: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.round((now.getTime() - when.getTime()) / 60000));
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}
