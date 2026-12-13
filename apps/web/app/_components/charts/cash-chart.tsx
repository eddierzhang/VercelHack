import { usd } from "@/lib/format";

/**
 * Cash in the bank by month: your baseline against this week's projection.
 * Comes with a one-sentence summary and the numbers as a table.
 */
export function CashChart({ baseline, current, baselineRunway, currentRunway, className = "" }: {
  baseline: readonly number[];
  current: readonly number[];
  baselineRunway: number;
  currentRunway: number;
  className?: string;
}) {
  const width = 300;
  const height = 96;
  const pad = { left: 4, right: 4, top: 6, bottom: 16 };
  const months = Math.min(baseline.length, current.length);
  // Show up to a little past where the later line reaches zero.
  const last = Math.min(months - 1, Math.ceil(Math.max(baselineRunway, currentRunway)) + 2);
  const top = Math.max(baseline[0] ?? 0, current[0] ?? 0, 1);
  const x = (month: number) => pad.left + (month / last) * (width - pad.left - pad.right);
  const y = (cash: number) => pad.top + (1 - Math.max(0, cash) / top) * (height - pad.top - pad.bottom);
  const line = (series: readonly number[]) =>
    series.slice(0, last + 1).map((cash, month) => `${month === 0 ? "M" : "L"}${x(month).toFixed(1)},${y(cash).toFixed(1)}`).join(" ");
  const summary =
    `Cash starts at ${usd(baseline[0] ?? 0)}. On your baseline it runs out after ${baselineRunway} months; ` +
    `on this week's projection, after ${currentRunway} months.`;

  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary} className="h-auto w-full">
        <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} stroke="var(--border)" />
        <path d={line(baseline)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={line(current)} fill="none" stroke="var(--accent)" strokeWidth="2" />
        <text x={pad.left} y={height - 3} fontSize="9" fill="var(--muted)">now</text>
        <text x={width - pad.right} y={height - 3} fontSize="9" fill="var(--muted)" textAnchor="end">month {last}</text>
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
        <span><span aria-hidden className="font-bold text-accent">—</span> this week</span>
        <span><span aria-hidden className="font-bold">┄</span> baseline</span>
      </figcaption>
      <details className="mt-1 text-xs text-muted">
        <summary className="cursor-pointer">Cash by month, as a table</summary>
        <p className="mt-1">{summary}</p>
        <table className="mt-1 w-full text-left">
          <thead>
            <tr><th className="font-medium">Month</th><th className="font-medium">Baseline</th><th className="font-medium">This week</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: last + 1 }, (_, month) => (
              <tr key={month}>
                <td>{month}</td>
                <td>{usd(Math.max(0, baseline[month] ?? 0))}</td>
                <td>{usd(Math.max(0, current[month] ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
