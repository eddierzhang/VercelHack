import type { ReactNode } from "react";
import * as f from "@/lib/format";

/** "▼ down 1.2 months from your baseline": the direction is said in words and by an arrow, not by colour alone. */
export function RunwayDelta({ delta, compared }: { delta: number; compared: string }) {
  const flat = Math.abs(delta) < 0.05;
  const tone = flat ? "border-border bg-card text-muted" : delta < 0 ? "border-neg/30 bg-removed-bg text-neg" : "border-pos/30 bg-added-bg text-pos";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${tone}`}>
      <span aria-hidden>{flat ? "●" : delta < 0 ? "▼" : "▲"}</span>
      {f.monthsChange(delta)} {compared}
    </span>
  );
}

/** The runway figure, large: the one number each screen is about. */
export function HeroRunway({ value, range, delta, compared, testId, wrap = (node) => node }: {
  value: number;
  range?: readonly [number, number];
  /** Change in months against whatever `compared` names. Omit when there is nothing to compare with. */
  delta?: number;
  compared?: string;
  testId?: string;
  /** Wraps the figure, for example in a popover that shows how it was worked out. */
  wrap?: (figure: ReactNode) => ReactNode;
}) {
  const { number, unit } = f.monthsParts(value);
  const spread = range && f.monthsParts(range[0]).number !== f.monthsParts(range[1]).number ? range : null;
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <p className="flex items-baseline gap-2 leading-none" data-testid={testId}>
        {wrap(<span className="text-6xl font-bold tracking-tight sm:text-7xl">{number}</span>)}
        <span className="text-xl font-semibold text-muted">{unit}</span>
        {spread && <span className="sr-only">, likely between {f.monthsParts(spread[0]).number} and {f.monthsParts(spread[1]).number}</span>}
      </p>
      <div className="flex flex-col items-start gap-1 pb-1.5">
        {delta !== undefined && compared && <RunwayDelta delta={delta} compared={compared} />}
        {spread && (
          <span className="text-sm text-muted" aria-hidden>
            range {f.monthsParts(spread[0]).number} to {f.monthsParts(spread[1]).number}
          </span>
        )}
      </div>
    </div>
  );
}
