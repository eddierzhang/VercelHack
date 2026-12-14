// Everything the brief screen derives from a brief and the reader's edited assumptions.
// Pure: no React, no network. All figures come from the engine.
import { runItem, type Item } from "../../../packages/engine/engine.ts";
import type { Assumption, Brief, Chain, ChainResult } from "../../../packages/engine/schemas.ts";

/** Edited assumption values, by chain trigger then assumption name. */
export type Overrides = Record<string, Record<string, number>>;

const clamp = (value: number, a: Assumption) => Math.min(a.max ?? value, Math.max(a.min ?? value, value));

/** "price_cut.growthPerTenPctCut:0.015;feature_launch.months:9" → overrides, clamped to each range. */
export function parseOverrides(text: string | null | undefined, chains: readonly Chain[]): Overrides {
  const out: Overrides = {};
  for (const part of (text ?? "").split(";")) {
    const match = /^([^.:;]+)\.([^.:;]+):(-?[0-9.]+(?:e-?[0-9]+)?)$/.exec(part);
    if (!match) continue;
    const assumption = chains.find((c) => c.trigger === match[1])?.assumptions.find((a) => a.name === match[2]);
    const value = Number(match[3]);
    if (!assumption || !Number.isFinite(value)) continue;
    const clamped = clamp(value, assumption);
    if (clamped !== assumption.default) (out[match[1]!] ??= {})[match[2]!] = clamped;
  }
  return out;
}

export function serializeOverrides(overrides: Overrides): string {
  return Object.entries(overrides)
    .flatMap(([trigger, values]) => Object.entries(values).map(([name, value]) => `${trigger}.${name}:${value}`))
    .join(";");
}

export function setOverride(overrides: Overrides, chain: Chain, name: string, value: number | null): Overrides {
  const assumption = chain.assumptions.find((a) => a.name === name);
  const next: Overrides = { ...overrides, [chain.trigger]: { ...overrides[chain.trigger] } };
  if (!assumption || value === null || clamp(value, assumption) === assumption.default) delete next[chain.trigger]![name];
  else next[chain.trigger]![name] = clamp(value, assumption);
  if (Object.keys(next[chain.trigger]!).length === 0) delete next[chain.trigger];
  return next;
}

export const isEdited = (overrides: Overrides) => Object.keys(overrides).length > 0;

/** The chain inputs of every signal and prediction in the brief. */
export function itemsOf(brief: Brief): Item[] {
  return [...brief.signals, ...brief.predictions].map((x) => ({ id: x.id, trigger: x.trigger, params: x.params }));
}

/** Reruns every chain in the brief with the edited assumptions. With none edited this equals the published results. */
export function rerun(brief: Brief, overrides: Overrides): Map<string, ChainResult> {
  const out = new Map<string, ChainResult>();
  for (const item of itemsOf(brief)) {
    if (!brief.chains.some((c) => c.trigger === item.trigger)) continue;
    out.set(item.id, runItem(brief.profile, brief.chains, { ...item, overrides: overrides[item.trigger] }));
  }
  return out;
}

export function headline(brief: Brief, results: Map<string, ChainResult>) {
  const hits = brief.signals.flatMap((signal) => {
    const result = results.get(signal.id);
    return result ? [{ signal, result }] : [];
  });
  if (hits.length === 0) return null;
  return hits.reduce((a, b) => (b.result.runwayDelta < a.result.runwayDelta ? b : a));
}

const namesIn = (text: string) => [...text.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)].map((m) => m[0]);

/** The assumptions and derived values a step's wording uses, for its "why" popover. */
export function stepInputs(chain: Chain, stepIndex: number) {
  const template = chain.steps[stepIndex];
  if (template === undefined) return { assumptions: [] as Assumption[], derived: [] as Chain["derive"] };
  const used = new Set([...template.matchAll(/\{([^{}:]+)/g)].map((m) => m[1]!));
  const derived = chain.derive.filter((d) => used.has(d.name));
  for (const d of derived) for (const name of namesIn(String(d.value))) used.add(name);
  return { assumptions: chain.assumptions.filter((a) => used.has(a.name)), derived };
}

/**
 * Which step moves runway most: each effect is run on its own, and the step whose wording
 * uses that effect's value wins. Falls back to the last step (the runway result).
 */
export function biggestStep(brief: Brief, chain: Chain, item: Item, result: ChainResult): number {
  let best = { index: result.steps.length - 1, size: -1 };
  for (const effect of chain.effects) {
    const solo = runItem(brief.profile, [{ ...chain, effects: [effect] }], item);
    const size = Math.abs(solo.runwayDelta);
    const names = new Set(namesIn(String(effect.value)));
    let index = chain.steps.findIndex((s) => [...s.matchAll(/\{([^{}:]+)/g)].some((m) => names.has(m[1]!)));
    // An effect on growth or churn with no step of its own shows up in the "growth before → after" step.
    if (index < 0 && ["growth", "newDealPrice", "churn"].includes(effect.type)) {
      index = chain.steps.findIndex((s) => s.includes("{growthAfter"));
    }
    if (index >= 0 && size > best.size) best = { index, size };
  }
  return best.index;
}

export type ResponseOption = { key: string; title: string; value: number; result: ChainResult };

/**
 * The same change under each response open to you: the chain's "decision" assumption at its
 * lowest, middle and highest value (for a price cut: hold, match half, match fully).
 */
export function responseOptions(brief: Brief, item: Item, overrides: Overrides): { assumption: Assumption; options: ResponseOption[] } | null {
  const chain = brief.chains.find((c) => c.trigger === item.trigger);
  const assumption = chain?.assumptions.find((a) => a.decision && a.min !== undefined && a.max !== undefined);
  if (!chain || !assumption) return null;
  const { min, max } = assumption as Required<Pick<Assumption, "min" | "max">>;
  const titles: Record<string, [string, string, string]> = {
    matchShare: ["Hold your price", "Match half the cut", "Match the cut fully"],
  };
  const [low, mid, high] = titles[assumption.name] ?? ["Lowest", "Middle", "Highest"];
  const options = [
    { key: "low", title: low, value: min },
    { key: "mid", title: mid, value: (min + max) / 2 },
    { key: "high", title: high, value: max },
  ].map((o) => ({
    ...o,
    result: runItem(brief.profile, brief.chains, { ...item, overrides: { ...overrides[item.trigger], [assumption.name]: o.value } }),
  }));
  return { assumption, options };
}

/** The option needing the least extra cash to reach breakeven, or null when none reaches it or they tie. */
export function leastCash(options: readonly ResponseOption[]): string | null {
  const reachable = options.filter((o) => o.result.cashShort !== null);
  if (reachable.length === 0) return null;
  const best = reachable.reduce((a, b) => (b.result.cashShort! < a.result.cashShort! ? b : a));
  if (reachable.length === options.length && reachable.every((o) => o.result.cashShort === best.result.cashShort)) return null;
  return best.key;
}

/** In words, what a signal's type means for the headline. */
export function changeWord(type: Brief["signals"][number]["type"]): string {
  return type === "price" ? "price change" : type === "launch" ? "launch" : type === "funding" ? "funding round" : "move";
}
