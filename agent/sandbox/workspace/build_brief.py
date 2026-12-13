#!/usr/bin/env python3
"""Render the weekly Runway Radar brief as one self-contained HTML page.

Usage: python3 build_brief.py brief.json brief.html

brief.json:
{
  "meta": {"runDate", "startup", "competitors": [names], "demo": bool},
  "baselineRunway": 13.5,
  "signals": [{"id", "competitor", "type", "change", "date", "sourceUrl", "source": "public"}],
  "predictions": [{"id", "competitor", "prediction", "confidence", "confidenceWhy",
                   "evidence": [{"text", "url"}], "whatWouldChangeMind"}],
  "results": [<runway.py result, one per signal or prediction id>],
  "scorecard": [{"competitor", "prediction", "madeOn", "status"}],
  "question": "..."
}
"""
import html
import json
import sys

C = {"ink": "#1d2330", "muted": "#6b7280", "grid": "#e5e7eb", "soft": "#f6f7f9",
     "neg": "#b42318", "pos": "#067647", "accent": "#1f4fa3", "hl": "#fff4e5"}


def esc(s):
    return html.escape(str(s if s is not None else ""))


def months(x):
    return f"{x:g}"


def delta(x):
    if abs(x) < 0.05:
        return "±0"
    return f"{x:+.1f}".replace("-", "−")


def link(url, text="source"):
    if not url:
        return ""
    return f'<a href="{esc(url)}" rel="noopener">{esc(text)}</a>'


def chain_row(result):
    steps = result["steps"]
    boxes = []
    for i, s in enumerate(steps):
        cls = "step last" if i == len(steps) - 1 else "step"
        boxes.append(f'<div class="{cls}">{esc(s)}</div>')
    return '<div class="chain">' + '<span class="arrow">→</span>'.join(boxes) + "</div>"


INPUT_ROWS = [
    ("mrr", "MRR", "usd"), ("netBurn", "Net burn / month", "usd"), ("cash", "Cash", "usd"),
    ("monthlyGrowth", "New MRR growth / month", "pct"), ("monthlyChurn", "Churn / month", "pct"),
    ("grossMargin", "Gross margin", "pct"), ("pricePerSeat", "Price per seat / month", "usd0"),
]


def fmt_input(v, kind):
    if kind == "usd":
        return f"${v / 1000:,.0f}k" if abs(v) < 1_000_000 else f"${v / 1_000_000:,.2f}M"
    if kind == "usd0":
        return f"${v:,.2f}".replace(".00", "")
    return f"{v * 100:.1f}%".replace(".0%", "%")


def inputs_table(profile, sources):
    if not profile or not sources:
        return ""
    rows = "".join(
        f"<tr><td>{label}</td><td>{fmt_input(profile[key], kind)}</td>"
        f"<td><span class='tag'>{esc(sources.get(key, 'assumed'))}</span></td></tr>"
        for key, label, kind in INPUT_ROWS if profile.get(key) is not None
    )
    return ("<h2>Startup inputs</h2><table><thead><tr><th>Input</th><th>Value</th><th>Label</th></tr></thead>"
            f"<tbody>{rows}</tbody></table>")


def found_table(found):
    if not found:
        return ""
    rows = "".join(
        f"<tr><td>{link(f.get('url'), f['name'])}</td><td>{esc(f.get('currentPrice') or '—')} {link(f.get('pricingUrl'), 'pricing')}</td>"
        f"<td>{esc(f.get('whyPicked', ''))}</td></tr>"
        for f in found
    )
    return ("<h2>Competitors found</h2><table><thead><tr><th>Competitor</th><th>Current price</th><th>Why picked</th></tr></thead>"
            f"<tbody>{rows}</tbody></table>")


def headline(data, by_id):
    base = data["baselineRunway"]
    hits = [(by_id[s["id"]], s) for s in data.get("signals", []) if s["id"] in by_id]
    if not hits:
        return f"No material changes this week. Runway unchanged at {months(base)} months."
    worst, sig = min(hits, key=lambda h: h[0]["runwayDelta"])
    return (f"Runway {months(worst['runwayAfter'])} months ({delta(worst['runwayDelta'])}) "
            f"after {sig['competitor']}'s {sig['type'].replace('_', ' ')}")


def build(data):
    by_id = {r["id"]: r for r in data.get("results", [])}
    meta = data.get("meta", {})
    signals = data.get("signals", [])
    preds = sorted(data.get("predictions", []), key=lambda p: by_id.get(p["id"], {}).get("runwayDelta", 0))

    sig_rows = "".join(
        f"<tr><td>{esc(s['competitor'])}</td><td>{esc(s['change'])}</td><td>{esc(s.get('date', ''))}</td>"
        f"<td>{link(s.get('sourceUrl'))}</td><td><span class='tag'>{esc(s.get('source', 'public'))}</span></td>"
        f"<td class='{'neg' if by_id.get(s['id'], {}).get('runwayDelta', 0) < 0 else 'pos'}'>"
        f"{delta(by_id[s['id']]['runwayDelta']) + ' mo' if s['id'] in by_id else '—'}</td></tr>"
        for s in signals
    ) or "<tr><td colspan='6'>No material changes detected.</td></tr>"

    chains = "".join(
        f"<div class='chainblock'><h3>{esc(s['competitor'])}: {esc(by_id[s['id']]['chainName'])}</h3>{chain_row(by_id[s['id']])}</div>"
        for s in sorted(signals, key=lambda s: by_id.get(s["id"], {}).get("runwayDelta", 0)) if s["id"] in by_id
    )

    pred_cards = "".join(
        f"""<div class="pred"><div class="predhead"><b>{esc(p['competitor'])}</b>: {esc(p['prediction'])}
        <span class="conf {esc(p.get('confidence', 'low'))}">{esc(p.get('confidence', 'low'))} confidence</span></div>
        <div class="muted">{esc(p.get('confidenceWhy', ''))}</div>
        <div class="muted">Evidence: {' · '.join(link(e.get('url'), e.get('text', 'source')) for e in p.get('evidence', []))}</div>
        {('<div><b>If it ships:</b> ' + chain_row(by_id[p['id']]) + '</div>') if p['id'] in by_id else ''}
        <div class="muted">What would change our mind: {esc(p.get('whatWouldChangeMind', ''))}</div></div>"""
        for p in preds
    ) or "<p class='muted'>No predictions this week.</p>"

    score = data.get("scorecard", [])
    counts = {k: sum(1 for x in score if x.get("status") == k) for k in ("came true", "missed", "open")}
    score_rows = "".join(
        f"<tr><td>{esc(x.get('madeOn', ''))}</td><td>{esc(x.get('competitor', ''))}</td><td>{esc(x.get('prediction', ''))}</td><td>{esc(x.get('status', 'open'))}</td></tr>"
        for x in score
    )
    score_html = (
        f"<p class='muted'>Came true {counts['came true']} · missed {counts['missed']} · open {counts['open']}</p>"
        f"<table><thead><tr><th>Made</th><th>Competitor</th><th>Prediction</th><th>Status</th></tr></thead><tbody>{score_rows}</tbody></table>"
        if score else "<p class='muted'>No past predictions yet.</p>"
    )

    seen, assumptions = set(), []
    for r in data.get("results", []):
        for a in r["assumptions"]:
            key = (r["chainName"], a["name"])
            if key not in seen:
                seen.add(key)
                assumptions.append((r["chainName"], a))
    assumption_rows = "".join(
        f"<tr><td>{esc(chain)}</td><td><code>{esc(a['name'])}</code></td><td>{a['value']:g}</td><td>{esc(a['why'])}</td></tr>"
        for chain, a in assumptions
    )

    demo = "<div class='demo'>Demo run: signals come from a recorded fixture of three fictional competitors.</div>" if meta.get("demo") else ""
    if meta.get("adhoc"):
        demo = ("<div class='demo'>First look at these competitors: changes come from the last 14 days of news, "
                "not a week-over-week comparison.</div>")
    url = (data.get("profile") or {}).get("url")
    site = f" · {link(url, url)}" if url else ""

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Runway Radar · {esc(meta.get('startup', ''))} · {esc(meta.get('runDate', ''))}</title>
<style>
* {{ box-sizing:border-box; }}
body {{ margin:0; font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; color:{C['ink']}; }}
main {{ max-width:1040px; margin:0 auto; padding:36px 28px 64px; }}
.eyebrow {{ text-transform:uppercase; letter-spacing:.08em; font-size:12px; color:{C['muted']}; font-weight:600; }}
h1 {{ margin:6px 0; font-size:28px; letter-spacing:-.01em; }}
h2 {{ font-size:17px; margin:34px 0 10px; }}
h3 {{ font-size:14px; margin:14px 0 6px; }}
.muted, .meta {{ color:{C['muted']}; font-size:13.5px; }}
.demo {{ background:{C['hl']}; border-radius:8px; padding:8px 12px; margin:12px 0; font-size:13.5px; }}
table {{ width:100%; border-collapse:collapse; font-size:13.5px; }}
th {{ text-align:left; color:{C['muted']}; font-size:12px; font-weight:600; padding:7px 8px; border-bottom:1px solid {C['grid']}; }}
td {{ padding:7px 8px; border-bottom:1px solid {C['grid']}; vertical-align:top; }}
td.neg {{ color:{C['neg']}; font-weight:600; }} td.pos {{ color:{C['pos']}; font-weight:600; }}
.tag {{ font-size:11.5px; background:{C['soft']}; border:1px solid {C['grid']}; border-radius:4px; padding:1px 6px; }}
.chain {{ display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:4px 0 8px; }}
.step {{ border:1px solid {C['grid']}; border-radius:8px; padding:8px 10px; font-size:13.5px; background:#fff; max-width:260px; }}
.step.last {{ background:{C['hl']}; border-color:#f5c27a; font-weight:600; }}
.arrow {{ color:{C['muted']}; }}
.pred {{ border:1px solid {C['grid']}; border-radius:10px; padding:12px 14px; margin:10px 0; }}
.predhead {{ margin-bottom:4px; }}
.conf {{ font-size:11.5px; border-radius:4px; padding:1px 6px; margin-left:6px; background:{C['soft']}; border:1px solid {C['grid']}; }}
.question {{ background:{C['soft']}; border-radius:10px; padding:14px 18px; font-size:16px; }}
a {{ color:{C['accent']}; }}
.note {{ font-size:12.5px; color:{C['muted']}; margin-top:36px; border-top:1px solid {C['grid']}; padding-top:12px; }}
</style></head><body><main>
<div class="eyebrow">Runway Radar · weekly brief · {esc(meta.get('runDate', ''))}</div>
<h1>{esc(headline(data, by_id))}</h1>
<div class="meta">{esc(meta.get('startup', ''))}{site} · baseline runway {months(data['baselineRunway'])} months · watching {esc(', '.join(meta.get('competitors', [])))}</div>
{demo}
{inputs_table(data.get('profile'), data.get('profileSources'))}
{found_table(data.get('found'))}

<h2>What changed</h2>
<table><thead><tr><th>Competitor</th><th>Change</th><th>Date</th><th>Source</th><th>Label</th><th>Runway</th></tr></thead><tbody>{sig_rows}</tbody></table>

<h2>What it does to our runway</h2>
{chains or "<p class='muted'>Nothing to chain this week.</p>"}

<h2>Likely next moves</h2>
<p class="muted">Speculation from public signals only, sorted by runway impact if it ships.</p>
{pred_cards}
{'' if meta.get('adhoc') else '<h3>Prediction scorecard</h3>' + score_html}

<h2>Assumptions used</h2>
<table><thead><tr><th>Chain</th><th>Assumption</th><th>Value</th><th>Why</th></tr></thead><tbody>{assumption_rows}</tbody></table>

<h2>Question for the team</h2>
<div class="question">{esc(data.get('question', ''))}</div>

<p class="note">Runway is a month-by-month cash projection from the startup profile. Each chain changes one or two inputs
and reruns it; the defaults are starting points, not research. Competitor facts come only from public pages and are labeled.
Predictions are speculation, not statements about what any company is building.</p>
</main></body></html>"""


def main():
    data = json.load(open(sys.argv[1]))
    with open(sys.argv[2], "w") as f:
        f.write(build(data))
    print(sys.argv[2])


if __name__ == "__main__":
    main()
