import Link from "next/link";
import * as f from "@/lib/format";

type Point = { runId: string; runDate: string; runway: number };

/** The headline runway of each published brief, oldest to newest. Each point opens its brief. */
export function RunwayChart({ points }: { points: readonly Point[] }) {
  const width = 640;
  const height = 180;
  const pad = { left: 36, right: 16, top: 12, bottom: 24 };
  const values = points.map((p) => p.runway);
  const low = Math.floor(Math.min(...values) - 1);
  const high = Math.ceil(Math.max(...values) + 1);
  const x = (index: number) => pad.left + (points.length === 1 ? 0.5 : index / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - low) / (high - low)) * (height - pad.top - pad.bottom);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const summary =
    points.length === 1
      ? `One brief so far: ${f.months(last.runway)} on ${f.date(last.runDate)}.`
      : `Across ${points.length} briefs, your runway went from ${f.months(first.runway)} on ${f.date(first.runDate)} to ${f.months(last.runway)} on ${f.date(last.runDate)}, ${f.monthsChange(last.runway - first.runway)}.`;
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={summary} className="h-auto w-full">
        {[low, (low + high) / 2, high].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" />
            <text x={pad.left - 6} y={y(tick) + 3} fontSize="10" textAnchor="end" fill="var(--muted)">{tick}</text>
          </g>
        ))}
        <path d={points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.runway).toFixed(1)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {points.map((p, i) => (
          <Link key={p.runId} href={`/briefs/${p.runId}`} aria-label={`${f.date(p.runDate)}: ${f.months(p.runway)}. Open this brief.`}>
            <circle cx={x(i)} cy={y(p.runway)} r="5" fill="var(--background)" stroke="var(--accent)" strokeWidth="2" />
            <circle cx={x(i)} cy={y(p.runway)} r="12" fill="transparent" />
          </Link>
        ))}
        <text x={pad.left} y={height - 6} fontSize="10" fill="var(--muted)">{f.date(first.runDate)}</text>
        <text x={width - pad.right} y={height - 6} fontSize="10" textAnchor="end" fill="var(--muted)">{f.date(last.runDate)}</text>
      </svg>
      <figcaption className="mt-1 text-sm text-muted">{summary} Runway in months; the same figures are in the table below.</figcaption>
    </figure>
  );
}
