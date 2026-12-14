"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { months as monthsText, monthsParts, usd } from "@/lib/format";

/**
 * Cash in the bank by month: your baseline against this week's projection.
 * Hover, or focus and use the arrow keys, to read both lines at a month. Comes with a
 * one-sentence summary and the numbers as a table.
 */
export function CashChart({ baseline, current, baselineRunway, currentRunway, className = "" }: {
  baseline: readonly number[];
  current: readonly number[];
  baselineRunway: number;
  currentRunway: number;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 560;
  const height = 204;
  const pad = { left: 46, right: 14, top: 26, bottom: 26 };
  const count = Math.min(baseline.length, current.length);
  // Show past where the later line reaches zero, leaving room for its label.
  const last = Math.max(1, Math.min(count - 1, Math.ceil(Math.max(baselineRunway, currentRunway)) + 4));
  // The scale covers the highest cash on either line across the months shown (cash can rise
  // above where it starts when the company turns profitable), rounded up to a tidy figure.
  const peak = Math.max(1, ...baseline.slice(0, last + 1), ...current.slice(0, last + 1));
  const unit = 10 ** Math.floor(Math.log10(peak));
  const top = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * unit).find((v) => v >= peak) ?? peak;
  const plotW = width - pad.left - pad.right;
  const x = (month: number) => pad.left + (month / last) * plotW;
  const y = (cash: number) => pad.top + (1 - Math.max(0, cash) / top) * (height - pad.top - pad.bottom);
  // Each line stops where cash reaches zero, at the runway month.
  const points = (series: readonly number[], runway: number) => {
    const out: [number, number][] = [];
    for (let month = 0; month <= last && month < runway; month++) out.push([x(month), y(series[month] ?? 0)]);
    if (runway <= last) out.push([x(runway), y(0)]);
    return out;
  };
  const path = (pts: [number, number][]) => pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const currentPts = points(current, currentRunway);
  const baselinePts = points(baseline, baselineRunway);
  const area = `${path(currentPts)} L${currentPts[currentPts.length - 1]![0].toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`;
  const same = Math.abs(baselineRunway - currentRunway) < 0.05;
  const currentLater = same || currentRunway > baselineRunway;
  const yTicks = [0, top / 2, top];
  // At most seven month labels, so they never run into each other however long the chart is.
  const step = [3, 6, 12].find((s) => last / s <= 6) ?? 12;
  const xTicks = Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step);
  // A runway that reaches the end of the projection means cash never ran out in it.
  const outcome = (runway: number) => (runway > last ? `it does not run out in the ${count} months projected` : `it runs out after ${monthsText(runway)}`);
  const summary = `Cash starts at ${usd(baseline[0] ?? 0)}. On your baseline ${outcome(baselineRunway)}; on this week's projection ${outcome(currentRunway)}.`;

  const fromPointer = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const month = Math.round(((event.clientX - box.left) / box.width) * last);
    setHover(Math.min(last, Math.max(0, month)));
  };
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowRight") setHover((m) => Math.min(last, (m ?? -1) + 1));
    else if (event.key === "ArrowLeft") setHover((m) => Math.max(0, (m ?? 1) - 1));
    else if (event.key === "Escape") setHover(null);
    else return;
    event.preventDefault();
  };
  const at = (series: readonly number[], month: number) => Math.max(0, series[month] ?? 0);

  return (
    <figure className={className}>
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-muted">
        <span className="font-medium text-foreground">Cash in the bank, by month</span>
        <span className="flex gap-x-3">
          <span className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke="var(--series-1)" strokeWidth="2.5" /></svg>
            this week
          </span>
          {!same && (
            <span className="flex items-center gap-1.5">
              <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke="var(--series-2)" strokeWidth="2" strokeDasharray="5 3" /></svg>
              baseline
            </span>
          )}
        </span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${summary} Use the left and right arrow keys to read each month.`}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
          className="h-auto w-full rounded"
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth={tick === 0 ? 1.5 : 1} strokeDasharray={tick === 0 ? undefined : "2 4"} />
              <text x={pad.left - 8} y={y(tick) + 4} fontSize="11" textAnchor="end" fill="var(--muted)">{usd(tick)}</text>
            </g>
          ))}
          {xTicks.map((month) => (
            <text key={month} x={x(month)} y={height - 8} fontSize="11" textAnchor={month === 0 ? "start" : month === last ? "end" : "middle"} fill="var(--muted)">
              {month === 0 ? "now" : `month ${month}`}
            </text>
          ))}

          <path d={area} fill="var(--series-1)" opacity="0.1" />
          {!same && <path d={path(baselinePts)} fill="none" stroke="var(--series-2)" strokeWidth="2" strokeDasharray="6 4" strokeLinecap="round" />}
          <path d={path(currentPts)} fill="none" stroke="var(--series-1)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />

          {/* Where cash runs out: the point each line is drawn to. The later one is labelled on its
              right, where the plot is empty; the earlier one on its left. */}
          {!same && baselineRunway <= last && (
            <g>
              <circle cx={x(baselineRunway)} cy={y(0)} r="5" fill="var(--series-2)" stroke="var(--background)" strokeWidth="2" />
              <text x={x(baselineRunway) + (currentLater ? -9 : 9)} y={y(0) - 9} fontSize="11" textAnchor={currentLater ? "end" : "start"} fill="var(--muted)">
                baseline · {monthsParts(baselineRunway).number} mo
              </text>
            </g>
          )}
          {currentRunway <= last && (
            <g>
              <circle cx={x(currentRunway)} cy={y(0)} r="5.5" fill="var(--series-1)" stroke="var(--background)" strokeWidth="2" />
              <text x={x(currentRunway) + (currentLater ? 9 : -9)} y={y(0) - 9} fontSize="12" fontWeight="600" textAnchor={currentLater ? "start" : "end"} fill="var(--foreground)">
                cash runs out · {monthsParts(currentRunway).number} mo
              </text>
            </g>
          )}

          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top - 6} y2={y(0)} stroke="var(--muted)" strokeWidth="1" />
              {!same && hover < baselineRunway && <circle cx={x(hover)} cy={y(at(baseline, hover))} r="4.5" fill="var(--series-2)" stroke="var(--background)" strokeWidth="2" />}
              {hover < currentRunway && <circle cx={x(hover)} cy={y(at(current, hover))} r="4.5" fill="var(--series-1)" stroke="var(--background)" strokeWidth="2" />}
            </g>
          )}
          <rect
            x={pad.left}
            y={0}
            width={plotW}
            height={height - pad.bottom}
            fill="transparent"
            onPointerMove={fromPointer}
            onPointerDown={fromPointer}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hover !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-md"
            style={hover / last > 0.55 ? { right: `${(1 - x(hover) / width) * 100 + 2}%` } : { left: `${(x(hover) / width) * 100 + 2}%` }}
          >
            <p className="mb-0.5 text-muted">{hover === 0 ? "Now" : `Month ${hover}`}</p>
            <p className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <svg width="12" height="6" aria-hidden><line x1="0" x2="12" y1="3" y2="3" stroke="var(--series-1)" strokeWidth="2.5" /></svg>
                this week
              </span>
              <span className="font-semibold">{usd(at(current, hover))}</span>
            </p>
            {!same && (
              <p className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted">
                  <svg width="12" height="6" aria-hidden><line x1="0" x2="12" y1="3" y2="3" stroke="var(--series-2)" strokeWidth="2" strokeDasharray="4 2" /></svg>
                  baseline
                </span>
                <span className="font-semibold">{usd(at(baseline, hover))}</span>
              </p>
            )}
          </div>
        )}
      </div>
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
                <td>{usd(at(baseline, month))}</td>
                <td>{usd(at(current, month))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
