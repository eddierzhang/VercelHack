// A what-if is a chain plus the values to run it with. The model only picks those; the
// browser runs the numbers with the engine.
import type { Chain } from "@engine/schemas";

export type WhatIf = {
  question: string;
  /** One sentence on how the question was read. */
  reading: string;
  trigger: string;
  params: Record<string, number>;
  overrides: Record<string, number>;
};

/** Keeps only values the chain defines, each clamped to its range. */
export function clampWhatIf(chain: Chain, raw: { params?: Record<string, unknown>; overrides?: Record<string, unknown> }) {
  const params: Record<string, number> = {};
  for (const p of chain.params) {
    const value = Number(raw.params?.[p.name]);
    // Params are sizes of a change, as a fraction: keep them between 0 and 1.
    params[p.name] = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : (p.example ?? p.default ?? 0);
  }
  const overrides: Record<string, number> = {};
  for (const a of chain.assumptions) {
    const value = Number(raw.overrides?.[a.name]);
    if (!Number.isFinite(value) || raw.overrides?.[a.name] === null || raw.overrides?.[a.name] === undefined) continue;
    const clamped = Math.min(a.max ?? value, Math.max(a.min ?? value, value));
    if (clamped !== a.default) overrides[a.name] = clamped;
  }
  return { params, overrides };
}

const pairs = (values: Record<string, number>) => Object.entries(values).map(([k, v]) => `${k}:${v}`).join(",");
const unpairs = (text: string) =>
  Object.fromEntries(
    text
      .split(",")
      .map((part) => part.split(":"))
      .filter((p) => p.length === 2 && p[0] && Number.isFinite(Number(p[1])))
      .map(([k, v]) => [k, Number(v)]),
  ) as Record<string, number>;

/** For the address bar: "price_cut|cut:0.5|matchShare:1|reading text" */
export function serializeWhatIf(w: WhatIf): string {
  return [w.trigger, pairs(w.params), pairs(w.overrides), w.reading].join("|");
}

export function parseWhatIf(text: string | null, question: string | null, library: readonly Chain[]): WhatIf | null {
  if (!text) return null;
  const [trigger, params = "", overrides = "", ...reading] = text.split("|");
  const chain = library.find((c) => c.trigger === trigger);
  if (!chain) return null;
  return { question: question ?? "", reading: reading.join("|"), trigger: chain.trigger, ...clampWhatIf(chain, { params: unpairs(params), overrides: unpairs(overrides) }) };
}
