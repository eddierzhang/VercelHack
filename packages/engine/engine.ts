// TypeScript port of agent/sandbox/workspace/runway.py, so the browser can rerun the numbers.
// runway.py is the reference: `npm run check:chains` writes fixtures from it and
// engine.test.ts asserts this file matches them. Keep the arithmetic in the same order.
import type { Baseline, Chain, ChainResult, Profile } from "./schemas.ts";

export const HORIZON = 36;

export type Item = { id: string; trigger: string; params?: Record<string, number>; overrides?: Record<string, number>; label?: string };
type Names = Record<string, number>;
type Effect = { type: string; value: number; from: number; months: number };
type Row = { month: number; mrr: number; growth: number; margin: number; netBurn: number; cash: number };

/** Python's round(x, n): correctly rounded, exact ties go to the even digit. */
export function pyRound(x: number, digits = 0): number {
  // toFixed prints the exact stored value, so an exact tie shows as a lone trailing 5.
  const exact = Math.abs(x).toFixed(Math.min(100, digits + 40));
  const tail = exact.slice(exact.indexOf(".") + 1 + digits);
  if (/^50*$/.test(tail)) {
    const scale = 10 ** digits;
    const floor = Math.floor(Math.abs(x) * scale);
    return (Math.sign(x) * (floor % 2 === 0 ? floor : floor + 1)) / scale;
  }
  return Number(x.toFixed(digits));
}

function fixed(x: number, digits: number): string {
  const text = Math.abs(pyRound(x, digits)).toFixed(digits);
  return (x < 0 || Object.is(x, -0) ? "-" : "") + text;
}

function general(x: number): string {
  return String(Number(x.toPrecision(6)));
}

// ---- expressions: "-cut * matchShare", with + - * / **, parentheses, min, max, abs ----

export function evaluate(expr: string | number, names: Names): number {
  if (typeof expr === "number") return expr;
  const tokens = expr.match(/\s*(\*\*|[-+*/(),]|[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?|[A-Za-z_][A-Za-z0-9_]*)/gy);
  const src = (tokens ?? []).map((t) => t.trim());
  if (src.join("") !== expr.replace(/\s+/g, "")) throw new Error(`unsupported expression '${expr}'`);
  let i = 0;
  const peek = () => src[i];
  const take = () => src[i++];

  function sum(): number {
    let left = product();
    while (peek() === "+" || peek() === "-") left = take() === "+" ? left + product() : left - product();
    return left;
  }
  function product(): number {
    let left = unary();
    while (peek() === "*" || peek() === "/") left = take() === "*" ? left * unary() : left / unary();
    return left;
  }
  function unary(): number {
    if (peek() === "-") return take(), -unary();
    if (peek() === "+") return take(), +unary();
    return power();
  }
  function power(): number {
    const base = atom();
    if (peek() === "**") return take(), base ** unary();
    return base;
  }
  function atom(): number {
    const token = take();
    if (token === undefined) throw new Error(`unsupported expression '${expr}'`);
    if (token === "(") {
      const value = sum();
      if (take() !== ")") throw new Error(`unsupported expression '${expr}'`);
      return value;
    }
    if (/^[0-9.]/.test(token)) return Number(token);
    if (/^[A-Za-z_]/.test(token)) {
      if (peek() === "(") {
        take();
        const args: number[] = [];
        if (peek() !== ")") {
          args.push(sum());
          while (peek() === ",") take(), args.push(sum());
        }
        if (take() !== ")") throw new Error(`unsupported expression '${expr}'`);
        if (token === "min") return Math.min(...args);
        if (token === "max") return Math.max(...args);
        if (token === "abs" && args.length === 1) return Math.abs(args[0]!);
        throw new Error(`unsupported expression '${expr}'`);
      }
      if (!(token in names)) throw new Error(`unknown name '${token}' in '${expr}'`);
      return names[token]!;
    }
    throw new Error(`unsupported expression '${expr}'`);
  }

  const value = sum();
  if (i !== src.length) throw new Error(`unsupported expression '${expr}'`);
  return value;
}

// ---- projection ----

export function projectFull(profile: Profile, effects: readonly Effect[] = []) {
  let mrr = profile.mrr;
  let cash = profile.cash;
  const margin = profile.grossMargin;
  let opex = profile.netBurn + mrr * margin; // net burn = opex - gross profit
  const growth = profile.monthlyGrowth;
  const churn = profile.monthlyChurn;
  const opexGrowth = profile.opexGrowth ?? 0;

  const series: Row[] = [];
  const cashByMonth: number[] = [];
  let runway: number | null = null;
  let breakeven: number | null = null;
  let low = cash;
  for (let t = 0; t < HORIZON; t++) {
    let g = growth;
    let c = churn;
    let m = margin;
    let o = opex;
    for (const e of effects) {
      if (!(e.from <= t && t < e.from + e.months)) continue;
      if (e.type === "growth") g += e.value;
      else if (e.type === "newDealPrice") g *= 1 + e.value;
      else if (e.type === "churn") c += e.value;
      else if (e.type === "margin") m += e.value;
      else if (e.type === "opex") o += e.value;
    }
    for (const e of effects) {
      // one-off repricing of the whole base, applied once at its start month
      if (e.type === "price" && e.from === t) mrr *= 1 + e.value;
    }
    const burn = o - mrr * m;
    if (runway === null) {
      series.push({ month: t, mrr: pyRound(mrr), growth: pyRound(g - c, 4), margin: pyRound(m, 4), netBurn: pyRound(burn), cash: pyRound(cash) });
    }
    cashByMonth.push(pyRound(cash));
    if (breakeven === null && burn <= 0) breakeven = t;
    if (runway === null && burn > 0 && cash - burn < 0) runway = pyRound(t + cash / burn, 1);
    cash -= burn;
    if (breakeven === null) low = Math.min(low, cash);
    mrr *= 1 + g - c;
    opex *= 1 + opexGrowth;
  }
  return {
    runway: runway === null ? HORIZON : runway,
    series,
    breakevenMonth: breakeven,
    cashShort: breakeven === null ? null : pyRound(Math.max(0, -low)),
    cash: cashByMonth,
  };
}

export function baselineOf(profile: Profile): Baseline {
  const { runway, breakevenMonth, cashShort, cash } = projectFull(profile);
  return { runway, breakevenMonth, cashShort, cash };
}

function buildEffects(chain: Chain, names: Names): Effect[] {
  return chain.effects.map((e) => ({
    type: e.type,
    value: evaluate(e.value, names),
    from: Math.trunc(evaluate(e.fromMonth ?? 0, names)),
    months: Math.trunc(evaluate(e.months ?? HORIZON, names)),
  }));
}

function resolveNames(profile: Profile, chain: Chain, item: Item, overrides: Record<string, number>): Names {
  const names: Names = {};
  for (const [key, value] of Object.entries(profile)) if (typeof value === "number") names[key] = value;
  for (const a of chain.assumptions) names[a.name] = a.default;
  for (const p of chain.params) {
    const given = item.params?.[p.name];
    if (given === undefined && p.default === undefined) {
      throw new Error(`'${item.id}' needs param '${p.name}' for chain '${chain.trigger}'`);
    }
    names[p.name] = given ?? p.default ?? 0;
  }
  Object.assign(names, overrides);
  for (const d of chain.derive) names[d.name] = evaluate(d.value, names);
  return names;
}

function runwayRange(profile: Profile, chain: Chain, item: Item, overrides: Record<string, number>): [number, number] {
  const runways = [projectFull(profile, buildEffects(chain, resolveNames(profile, chain, item, overrides))).runway];
  for (const a of chain.assumptions) {
    if (a.decision || a.min === undefined || a.max === undefined) continue;
    for (const bound of [a.min, a.max]) {
      const names = resolveNames(profile, chain, item, { ...overrides, [a.name]: bound });
      runways.push(projectFull(profile, buildEffects(chain, names)).runway);
    }
  }
  return [Math.min(...runways), Math.max(...runways)];
}

/**
 * Several changes applied in one projection. Their effects compound: two changes that each cost
 * 0.6 months alone are not reported as 0.6, and usually cost more than 1.2 together, because each
 * one acts on revenue the other has already reduced.
 */
export function runCombined(profile: Profile, chains: readonly Chain[], items: readonly Item[]) {
  const effects = items.flatMap((item) => {
    const chain = chains.find((c) => c.trigger === item.trigger);
    if (!chain) throw new Error(`no chain for trigger '${item.trigger}'. Known: ${chains.map((c) => c.trigger).join(", ")}`);
    return buildEffects(chain, resolveNames(profile, chain, item, item.overrides ?? {}));
  });
  const base = projectFull(profile);
  const run = projectFull(profile, effects);
  return {
    count: items.length,
    runwayBefore: base.runway,
    runwayAfter: run.runway,
    runwayDelta: pyRound(run.runway - base.runway, 1),
    breakevenMonth: run.breakevenMonth,
    cashShort: run.cashShort,
    cash: run.cash,
  };
}

export function fmt(value: number, spec: string): string {
  if (spec === "pct") return `${fixed(value * 100, 1)}%`.replace(".0%", "%");
  if (spec === "+pct") {
    const v = value * 100;
    const text = fixed(v, 1);
    return `${text.startsWith("-") ? "" : "+"}${text}%`.replace(".0%", "%").replace("-", "−");
  }
  if (spec === "pts") {
    const v = value * 100;
    const unit = Math.abs(pyRound(v, 1)) === 1 ? "pt" : "pts";
    const text = fixed(v, 1);
    return `${text.startsWith("-") ? "" : "+"}${text}`.replaceAll(".0", "").replace("-", "−") + ` ${unit}`;
  }
  if (spec === "usd") return `$${pyRound(value / 1000).toLocaleString("en-US")}k`;
  return general(value);
}

function render(template: string, names: Names): string {
  return template.replace(/\{([^{}:]*)(?::([^{}]*))?\}/g, (whole, key: string, spec: string | undefined) =>
    key in names ? fmt(names[key]!, spec ?? "") : whole,
  );
}

export function runItem(profile: Profile, chains: readonly Chain[], item: Item): ChainResult {
  const chain = chains.find((c) => c.trigger === item.trigger);
  if (!chain) throw new Error(`no chain for trigger '${item.trigger}'. Known: ${chains.map((c) => c.trigger).join(", ")}`);
  const overrides = item.overrides ?? {};
  const names = resolveNames(profile, chain, item, overrides);

  const run = projectFull(profile, buildEffects(chain, names));
  const base = projectFull(profile);
  const m6 = Math.min(6, run.series.length - 1, base.series.length - 1);
  names.growthBefore = base.series[0]!.growth;
  names.growthAfter = run.series[0]!.growth;
  names.burnDeltaM6 = run.series[m6]!.netBurn - base.series[m6]!.netBurn;

  const steps = chain.steps.map((s) => render(s, names));
  steps.push(`Net burn at month 6 ${names.burnDeltaM6 >= 0 ? "+" : "−"}${fmt(Math.abs(names.burnDeltaM6), "usd")} a month`);
  steps.push(`Runway ${general(base.runway)} → ${general(run.runway)} months`);
  return {
    id: item.id,
    trigger: item.trigger,
    chainName: chain.name,
    label: item.label ?? chain.name,
    steps,
    runwayBefore: base.runway,
    runwayAfter: run.runway,
    runwayDelta: pyRound(run.runway - base.runway, 1),
    runwayRange: runwayRange(profile, chain, item, overrides),
    breakevenMonth: run.breakevenMonth,
    cashShort: run.cashShort,
    cash: run.cash,
    growthBefore: names.growthBefore,
    growthAfter: names.growthAfter,
    params: Object.fromEntries(chain.params.map((p) => [p.name, names[p.name]!])),
    derived: Object.fromEntries(chain.derive.map((d) => [d.name, names[d.name]!])),
    assumptions: chain.assumptions.map((a) => ({
      name: a.name,
      value: names[a.name]!,
      default: a.default,
      why: a.why,
      ...(a.min !== undefined ? { min: a.min } : {}),
      ...(a.max !== undefined ? { max: a.max } : {}),
      ...(a.decision !== undefined ? { decision: a.decision } : {}),
    })),
  };
}
