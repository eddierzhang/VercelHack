"use client";

import type { Brief, Chain, ChainResult } from "@engine/schemas";
import type { Item } from "@engine/engine";
import { AssumedBadge } from "../ui/badges";
import { Trace } from "../ui/trace";
import { biggestStep, stepInputs } from "@/lib/brief-model";
import { assumptionValue, label, pct } from "@/lib/format";

/**
 * One cause-and-effect chain, left to right: a numbered box per step. The step that moves
 * runway most is marked "biggest effect". Each box explains the assumptions behind it.
 */
export function ChainRow({ brief, chain, item, result }: { brief: Brief; chain: Chain; item: Item; result: ChainResult }) {
  const biggest = biggestStep(brief, chain, item, result);
  return (
    <ol className="flex flex-wrap items-stretch gap-y-2 lg:flex-nowrap" aria-label={`${chain.name}: steps`}>
      {result.steps.map((step, index) => {
        const inputs = stepInputs(chain, index);
        const last = index === result.steps.length - 1;
        const rows = [
          ...inputs.assumptions.map((a) => {
            const used = result.assumptions.find((x) => x.name === a.name);
            return {
              label: label(a.name),
              value: assumptionValue(a.name, used?.value ?? a.default),
              note: a.why,
              badge: <AssumedBadge />,
            };
          }),
          ...inputs.derived.map((d) => ({
            label: label(d.name),
            value: pct(result.derived[d.name] ?? 0),
            note: `Worked out as ${d.value}`,
          })),
        ];
        const note = last
          ? "The month-by-month cash projection, rerun with this chain's effects applied to your numbers."
          : rows.length === 0
            ? "Read from the projection: your numbers with this chain's effects applied."
            : undefined;
        return (
          <li key={index} className="flex min-w-0 items-stretch lg:flex-1">
            <div
              className={`flex max-w-56 min-w-0 flex-col justify-center rounded-lg border px-2 py-1.5 text-sm lg:max-w-none lg:flex-1 ${
                index === biggest ? "border-warn bg-warn-bg" : "border-border"
              } ${last ? "font-semibold" : ""}`}
            >
              <span className="text-xs text-muted">
                Step {index + 1}
                {index === biggest && <span className="font-semibold text-warn"> · biggest effect</span>}
              </span>
              <Trace title={`Step ${index + 1}: what it rests on`} rows={rows} note={note} className="no-underline">
                {step}
              </Trace>
            </div>
            {!last && <span aria-hidden className="flex items-center px-1 text-muted">→</span>}
          </li>
        );
      })}
    </ol>
  );
}
