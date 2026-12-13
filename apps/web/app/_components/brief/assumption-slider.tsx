"use client";

import { Slider } from "radix-ui";
import type { Assumption } from "@engine/schemas";
import { assumptionValue, label } from "@/lib/format";

/** One editable assumption: a slider between its low and high, with the current value in words. */
export function AssumptionSlider({ assumption, value, onChange, idPrefix }: {
  assumption: Assumption;
  value: number;
  onChange: (value: number | null) => void;
  idPrefix: string;
}) {
  const { min, max } = assumption;
  if (min === undefined || max === undefined) return null;
  const whole = [min, max, assumption.default].every(Number.isInteger) && /month/i.test(assumption.name);
  const step = whole ? 1 : (max - min) / 100;
  const edited = value !== assumption.default;
  const id = `${idPrefix}-${assumption.name}`;
  return (
    <div className="no-print flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label id={id} className="font-medium">{label(assumption.name)}</label>
        <span>
          {assumptionValue(assumption.name, value)}
          {edited && (
            <>
              {" "}
              <span className="rounded border border-warn px-1 text-xs text-warn">edited</span>{" "}
              <button type="button" className="cursor-pointer text-xs underline" onClick={() => onChange(null)}>
                reset
              </button>
            </>
          )}
        </span>
      </div>
      <Slider.Root
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([next]) => onChange(next === undefined ? null : Number(next.toFixed(6)))}
        className="relative flex h-5 w-full touch-none items-center select-none"
      >
        <Slider.Track className="relative h-1 grow rounded bg-border">
          <Slider.Range className="absolute h-full rounded bg-accent" />
        </Slider.Track>
        <Slider.Thumb
          aria-labelledby={id}
          aria-valuetext={assumptionValue(assumption.name, value)}
          className="block size-4 cursor-grab rounded-full border-2 border-accent bg-background"
        />
      </Slider.Root>
      <div className="flex justify-between text-xs text-muted">
        <span>{assumptionValue(assumption.name, min)}</span>
        <span>{assumptionValue(assumption.name, max)}</span>
      </div>
    </div>
  );
}
