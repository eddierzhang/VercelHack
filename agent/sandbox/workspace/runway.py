#!/usr/bin/env python3
"""Runway engine for Runway Radar.

Projects cash month by month from profile.json, then reruns the projection with
one chain rule from chains.json applied, so every runway change traces back to
named assumptions.

  cash[t+1] = cash[t] - (opex[t] - MRR[t] * margin[t])
  MRR[t+1]  = MRR[t] * (1 + growth[t] - churn[t])
  opex[t+1] = opex[t] * (1 + opexGrowth)

Runway is the month cash first goes below zero, capped at 36. Breakeven is the first
month net burn is zero or less. "Cash short" is the extra cash needed, beyond what is in
the bank, to reach breakeven; it is zero when breakeven comes before cash runs out.

Usage:
  python3 runway.py --profile profile.json --chains chains.json --items items.json   # prints results JSON
  python3 runway.py --profile profile.json --chains chains.json --check              # validates every chain

items.json is a list of {"id", "trigger", "params": {...}, "label"?}.
"""
import argparse
import ast
import json
import operator
import sys

HORIZON = 36

_OPS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.Pow: operator.pow, ast.USub: operator.neg, ast.UAdd: operator.pos,
}
_FUNCS = {"min": min, "max": max, "abs": abs}


def evaluate(expr, names):
    """Evaluate a small arithmetic expression ("-cut * matchShare") over named numbers. No other Python."""
    if isinstance(expr, (int, float)):
        return float(expr)

    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name):
            if node.id not in names:
                raise ValueError(f"unknown name '{node.id}' in '{expr}'")
            return float(names[node.id])
        if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](ev(node.left), ev(node.right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](ev(node.operand))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _FUNCS:
            return _FUNCS[node.func.id](*[ev(a) for a in node.args])
        raise ValueError(f"unsupported expression '{expr}'")

    return ev(ast.parse(str(expr), mode="eval"))


def project(profile, effects=()):
    """Month-by-month projection. Returns runway (months, one decimal) and the monthly series up to cash-out."""
    runway, series, _ = project_full(profile, effects)
    return runway, series


def project_full(profile, effects=()):
    """Like project, plus a dict: breakevenMonth (or None), cashShort (or None when breakeven is
    not reached within the horizon) and the cash at the start of every month of the horizon."""
    mrr = float(profile["mrr"])
    cash = float(profile["cash"])
    margin = float(profile["grossMargin"])
    opex = float(profile["netBurn"]) + mrr * margin  # net burn = opex - gross profit
    growth, churn = float(profile["monthlyGrowth"]), float(profile["monthlyChurn"])
    opex_growth = float(profile.get("opexGrowth", 0))

    series, cash_by_month = [], []
    runway, breakeven, low = None, None, cash
    for t in range(HORIZON):
        g, c, m, o = growth, churn, margin, opex
        for e in effects:
            if not (e["from"] <= t < e["from"] + e["months"]):
                continue
            if e["type"] == "growth":
                g += e["value"]
            elif e["type"] == "newDealPrice":
                g *= 1 + e["value"]
            elif e["type"] == "churn":
                c += e["value"]
            elif e["type"] == "margin":
                m += e["value"]
            elif e["type"] == "opex":
                o += e["value"]
        for e in effects:  # one-off repricing of the whole base, applied once at its start month
            if e["type"] == "price" and e["from"] == t:
                mrr *= 1 + e["value"]
        burn = o - mrr * m
        if runway is None:
            series.append({"month": t, "mrr": round(mrr), "growth": round(g - c, 4), "margin": round(m, 4),
                           "netBurn": round(burn), "cash": round(cash)})
        cash_by_month.append(round(cash))
        if breakeven is None and burn <= 0:
            breakeven = t
        if runway is None and burn > 0 and cash - burn < 0:
            runway = round(t + cash / burn, 1)
        cash -= burn
        if breakeven is None:
            low = min(low, cash)
        mrr *= 1 + g - c
        opex *= 1 + opex_growth
    extra = {
        "breakevenMonth": breakeven,
        "cashShort": None if breakeven is None else round(max(0.0, -low)),
        "cash": cash_by_month,
    }
    return (float(HORIZON) if runway is None else runway), series, extra


EFFECT_TYPES = {"growth", "newDealPrice", "churn", "margin", "opex", "price"}


def build_effects(chain, names):
    effects = []
    for e in chain.get("effects", []):
        if e["type"] not in EFFECT_TYPES:
            raise ValueError(f"chain '{chain['trigger']}': unknown effect type '{e['type']}'")
        effects.append({
            "type": e["type"],
            "value": evaluate(e["value"], names),
            "from": int(evaluate(e.get("fromMonth", 0), names)),
            "months": int(evaluate(e.get("months", HORIZON), names)),
        })
    return effects


def fmt(value, spec):
    if spec == "pct":
        return f"{value * 100:.1f}%".replace(".0%", "%").replace("-", "−")
    if spec == "+pct":
        return f"{value * 100:+.1f}%".replace(".0%", "%").replace("-", "−")
    if spec == "pts":
        unit = "pt" if abs(round(value * 100, 1)) == 1 else "pts"
        return f"{value * 100:+.1f}".replace(".0", "").replace("-", "−") + f" {unit}"
    if spec == "usd":
        return f"${value / 1000:,.0f}k"
    return f"{value:g}"


def render(template, names):
    """'{cut:pct}' -> '30%'. Unknown names are left as written."""
    out, i = [], 0
    while i < len(template):
        j = template.find("{", i)
        if j < 0:
            out.append(template[i:])
            break
        k = template.find("}", j)
        out.append(template[i:j])
        key, _, spec = template[j + 1:k].partition(":")
        out.append(fmt(names[key], spec) if key in names else template[j:k + 1])
        i = k + 1
    return "".join(out)


def resolve_names(profile, chain, item, overrides):
    names = {k: float(v) for k, v in profile.items() if isinstance(v, (int, float))}
    names.update({a["name"]: float(a["default"]) for a in chain.get("assumptions", [])})
    for p in chain.get("params", []):
        if p["name"] not in item.get("params", {}) and "default" not in p:
            raise ValueError(f"'{item['id']}' needs param '{p['name']}' for chain '{chain['trigger']}'")
        names[p["name"]] = float(item.get("params", {}).get(p["name"], p.get("default", 0)))
    names.update({k: float(v) for k, v in overrides.items()})
    for d in chain.get("derive", []):
        names[d["name"]] = evaluate(d["value"], names)
    return names


def runway_range(profile, chain, item, overrides):
    """Lowest and highest runway when each uncertain assumption is moved, one at a time, to its min and max.
    Assumptions marked "decision" are our own choice, not an uncertainty, and stay where they are."""
    runways = [project(profile, build_effects(chain, resolve_names(profile, chain, item, overrides)))[0]]
    for a in chain.get("assumptions", []):
        if a.get("decision") or "min" not in a or "max" not in a:
            continue
        for bound in (a["min"], a["max"]):
            names = resolve_names(profile, chain, item, {**overrides, a["name"]: bound})
            runways.append(project(profile, build_effects(chain, names))[0])
    return [min(runways), max(runways)]


def run_item(profile, chains_by_trigger, item, baseline):
    chain = chains_by_trigger.get(item["trigger"])
    if chain is None:
        raise ValueError(f"no chain for trigger '{item['trigger']}'. Known: {', '.join(chains_by_trigger)}")
    overrides = item.get("overrides", {})
    names = resolve_names(profile, chain, item, overrides)

    runway, series, extra = project_full(profile, build_effects(chain, names))
    base_runway, base_series = baseline
    m6 = min(6, len(series) - 1, len(base_series) - 1)
    names.update({
        "growthBefore": base_series[0]["growth"], "growthAfter": series[0]["growth"],
        "burnDeltaM6": series[m6]["netBurn"] - base_series[m6]["netBurn"],
    })
    steps = [render(s, names) for s in chain.get("steps", [])]
    steps.append(f"Net burn at month 6 {'+' if names['burnDeltaM6'] >= 0 else '−'}{fmt(abs(names['burnDeltaM6']), 'usd')} a month")
    steps.append(f"Runway {base_runway:g} → {runway:g} months")
    return {
        "id": item["id"],
        "trigger": item["trigger"],
        "chainName": chain["name"],
        "label": item.get("label", chain["name"]),
        "steps": steps,
        "runwayBefore": base_runway,
        "runwayAfter": runway,
        "runwayDelta": round(runway - base_runway, 1),
        "runwayRange": runway_range(profile, chain, item, overrides),
        "breakevenMonth": extra["breakevenMonth"],
        "cashShort": extra["cashShort"],
        "cash": extra["cash"],
        "growthBefore": names["growthBefore"],
        "growthAfter": names["growthAfter"],
        "params": {p["name"]: names[p["name"]] for p in chain.get("params", [])},
        "derived": {d["name"]: names[d["name"]] for d in chain.get("derive", [])},
        "assumptions": [
            {"name": a["name"], "value": names[a["name"]], "default": a["default"], "why": a.get("why", ""),
             **{k: a[k] for k in ("min", "max", "decision") if k in a}}
            for a in chain.get("assumptions", [])
        ],
    }


def baseline_summary(profile):
    runway, _, extra = project_full(profile)
    return {"runway": runway, **extra}


def check(profile, chains, fixtures=None):
    """Run every chain on the profile with its param defaults; fail loudly on any problem.
    With fixtures, also write every result (defaults, then each assumption at its min and max)
    so the TypeScript port can be tested against this engine."""
    baseline = project(profile)
    cases = []
    by_trigger = {c["trigger"]: c for c in chains["chains"]}
    if len(by_trigger) != len(chains["chains"]):
        raise ValueError("two chains share a trigger")
    print(f"baseline runway: {baseline[0]:g} months")
    for c in chains["chains"]:
        for a in c.get("assumptions", []):
            if not a.get("why"):
                raise ValueError(f"chain '{c['trigger']}': assumption '{a['name']}' needs a 'why'")
            if not (a.get("min", a["default"]) <= a["default"] <= a.get("max", a["default"])):
                raise ValueError(f"chain '{c['trigger']}': assumption '{a['name']}' default is outside min..max")
        params = {p["name"]: p.get("example", p.get("default", 0)) for p in c.get("params", [])}
        r = run_item(profile, by_trigger, {"id": c["trigger"], "trigger": c["trigger"], "params": params}, baseline)
        print(f"  {c['trigger']:<22} runway {r['runwayBefore']:g} → {r['runwayAfter']:g} ({r['runwayDelta']:+g})")
        cases.append({"item": {"id": c["trigger"], "trigger": c["trigger"], "params": params}, "result": r})
        for a in c.get("assumptions", []):
            for bound in (a.get("min"), a.get("max")):
                if bound is None:
                    continue
                item = {"id": f"{c['trigger']}-{a['name']}-{bound:g}", "trigger": c["trigger"], "params": params,
                        "overrides": {a["name"]: bound}}
                cases.append({"item": item, "result": run_item(profile, by_trigger, item, baseline)})
    if fixtures:
        with open(fixtures, "w") as f:
            json.dump({"baseline": baseline_summary(profile), "cases": cases}, f, indent=1)
            f.write("\n")
        print(f"wrote {len(cases)} fixtures to {fixtures}")
    print("ok")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--profile", required=True)
    p.add_argument("--chains", required=True)
    p.add_argument("--items")
    p.add_argument("--check", action="store_true")
    p.add_argument("--fixtures", help="with --check: write engine results here for the TypeScript parity test")
    args = p.parse_args()
    profile = json.load(open(args.profile))
    chains = json.load(open(args.chains))
    if args.check:
        check(profile, chains, args.fixtures)
        return
    if not args.items:
        sys.exit("--items or --check is required")
    items = json.load(open(args.items))
    baseline = project(profile)
    by_trigger = {c["trigger"]: c for c in chains["chains"]}
    results = [run_item(profile, by_trigger, it, baseline) for it in items]
    print(json.dumps({"baselineRunway": baseline[0], "baseline": baseline_summary(profile), "results": results}))


if __name__ == "__main__":
    main()
