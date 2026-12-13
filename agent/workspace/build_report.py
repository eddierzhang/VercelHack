#!/usr/bin/env python3
"""Turn combined scenario results into a self-contained HTML report.

Usage: python3 build_report.py results.json report.html [--summary summary.md]

results.json: {"meta": {...}, "portfolio": {...}, "results": [<simulate.py output>, ...]}
The summary is normally written by the agent (through AI Gateway). Without one,
a plain rule-based summary is generated so the report is never empty.
"""
import argparse
import html
import json

PALETTE = {
    "ink": "#1d2330",
    "muted": "#6b7280",
    "grid": "#e5e7eb",
    "band_outer": "#c7d7f2",
    "band_inner": "#86a8e0",
    "line": "#1f4fa3",
    "neg": "#b42318",
    "pos": "#067647",
    "bg": "#ffffff",
    "soft": "#f6f7f9",
}


def pct(x, digits=1, signed=True):
    s = f"{x * 100:+.{digits}f}%" if signed else f"{x * 100:.{digits}f}%"
    return s.replace("-", "−")


def esc(s):
    return html.escape(str(s))


def auto_summary(data):
    results = data["results"]
    worst = min(results, key=lambda r: r["terminal_return"]["p5"])
    best = max(results, key=lambda r: r["terminal_return"]["p50"])
    deepest = max(results, key=lambda r: r["max_drawdown"]["p95"])
    lines = [
        f"The hardest scenario for this portfolio is **{worst['name']}**: in the worst 5% of outcomes "
        f"the portfolio ends the year {pct(worst['terminal_return']['p5'])} or lower, and the chance of any loss is "
        f"{pct(worst['prob_loss'], 0, False)}.",
        f"Drawdowns are deepest under **{deepest['name']}**, where 1 path in 20 falls "
        f"{pct(deepest['max_drawdown']['p95'], 0, False)} or more from its peak at some point during the year.",
        f"The best median outcome is **{best['name']}** at {pct(best['terminal_return']['p50'])}.",
    ]
    return "\n\n".join(lines)


def md_to_html(text):
    out = []
    for para in [p.strip() for p in text.strip().split("\n\n") if p.strip()]:
        safe = esc(para)
        parts = safe.split("**")
        safe = "".join(f"<strong>{p}</strong>" if i % 2 else p for i, p in enumerate(parts))
        if all(l.strip().startswith(("- ", "* ")) for l in para.splitlines()):
            items = [l.strip()[2:] for l in safe.splitlines()]
            out.append("<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>")
        else:
            out.append(f"<p>{safe}</p>")
    return "\n".join(out)


def range_chart(results):
    """Horizontal p5–p95 range per scenario with the p25–p75 box and median tick."""
    w, row_h, left, right, top = 780, 44, 190, 30, 30
    h = top + row_h * len(results) + 34
    lo = min(r["terminal_return"]["p5"] for r in results)
    hi = max(r["terminal_return"]["p95"] for r in results)
    lo, hi = min(lo, -0.05) - 0.06, max(hi, 0.05) + 0.05
    sx = lambda v: left + (v - lo) / (hi - lo) * (w - left - right)
    svg = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Range of one-year returns by scenario">']
    step = 0.1
    t = round(lo / step) * step
    while t <= hi + 1e-9:
        x = sx(t)
        color = PALETTE["ink"] if abs(t) < 1e-9 else PALETTE["grid"]
        svg.append(f'<line x1="{x:.1f}" y1="{top - 8}" x2="{x:.1f}" y2="{h - 26}" stroke="{color}" stroke-width="1"/>')
        svg.append(f'<text x="{x:.1f}" y="{h - 8}" text-anchor="middle" class="axis">{pct(t, 0)}</text>')
        t += step
    for i, r in enumerate(results):
        y = top + i * row_h + row_h / 2
        tr = r["terminal_return"]
        svg.append(f'<text x="{left - 12}" y="{y + 4:.1f}" text-anchor="end" class="label">{esc(r["name"])}</text>')
        svg.append(f'<line x1="{sx(tr["p5"]):.1f}" y1="{y:.1f}" x2="{sx(tr["p95"]):.1f}" y2="{y:.1f}" stroke="{PALETTE["band_inner"]}" stroke-width="2"/>')
        svg.append(f'<rect x="{sx(tr["p25"]):.1f}" y="{y - 9:.1f}" width="{sx(tr["p75"]) - sx(tr["p25"]):.1f}" height="18" rx="3" fill="{PALETTE["band_outer"]}"/>')
        svg.append(f'<line x1="{sx(tr["p50"]):.1f}" y1="{y - 11:.1f}" x2="{sx(tr["p50"]):.1f}" y2="{y + 11:.1f}" stroke="{PALETTE["line"]}" stroke-width="3"/>')
        svg.append(f'<text x="{sx(tr["p5"]) - 6:.1f}" y="{y + 4:.1f}" text-anchor="end" class="small neg">{pct(tr["p5"], 0)}</text>')
        svg.append(f'<text x="{sx(tr["p95"]) + 6:.1f}" y="{y + 4:.1f}" class="small">{pct(tr["p95"], 0)}</text>')
    svg.append("</svg>")
    return "\n".join(svg)


def fan_chart(r, y_lo, y_hi):
    w, h, left, right, top, bottom = 340, 190, 40, 10, 14, 26
    fan = r["fan"]
    n = len(fan["p50"])
    sx = lambda i: left + i / (n - 1) * (w - left - right)
    sy = lambda v: top + (y_hi - v) / (y_hi - y_lo) * (h - top - bottom)

    def band(lo_key, hi_key, color):
        pts = [f"{sx(i):.1f},{sy(fan[hi_key][i]):.1f}" for i in range(n)]
        pts += [f"{sx(i):.1f},{sy(fan[lo_key][i]):.1f}" for i in reversed(range(n))]
        return f'<polygon points="{" ".join(pts)}" fill="{color}"/>'

    svg = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Portfolio value paths, {esc(r["name"])}">']
    for v in [0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4]:
        if y_lo <= v <= y_hi:
            color = PALETTE["muted"] if v == 1.0 else PALETTE["grid"]
            dash = 'stroke-dasharray="3 3"' if v == 1.0 else ""
            svg.append(f'<line x1="{left}" y1="{sy(v):.1f}" x2="{w - right}" y2="{sy(v):.1f}" stroke="{color}" stroke-width="1" {dash}/>')
            svg.append(f'<text x="{left - 6}" y="{sy(v) + 4:.1f}" text-anchor="end" class="axis">{pct(v - 1, 0)}</text>')
    svg.append(band("p5", "p95", PALETTE["band_outer"]))
    svg.append(band("p25", "p75", PALETTE["band_inner"]))
    line = " ".join(f"{sx(i):.1f},{sy(v):.1f}" for i, v in enumerate(fan["p50"]))
    svg.append(f'<polyline points="{line}" fill="none" stroke="{PALETTE["line"]}" stroke-width="2"/>')
    for wk, lbl in [(0, "Now"), (26, "6 mo"), (n - 1, "1 yr")]:
        svg.append(f'<text x="{sx(wk):.1f}" y="{h - 8}" text-anchor="middle" class="axis">{lbl}</text>')
    svg.append("</svg>")
    return "\n".join(svg)


def metrics_table(results):
    head = ("<tr><th>Scenario</th><th>Median</th><th>Bad year (5th pct)</th><th>Avg of worst 5%</th>"
            "<th>Chance of loss</th><th>Loss &gt; 10%</th><th>Typical max drawdown</th><th>Severe drawdown (95th pct)</th></tr>")
    rows = []
    for r in results:
        tr = r["terminal_return"]
        cls = lambda v: "neg" if v < 0 else "pos"
        rows.append(
            f"<tr><td>{esc(r['name'])}</td>"
            f"<td class='{cls(tr['p50'])}'>{pct(tr['p50'])}</td>"
            f"<td class='neg'>{pct(tr['p5'])}</td>"
            f"<td class='neg'>{pct(-r['cvar95'])}</td>"
            f"<td>{pct(r['prob_loss'], 0, False)}</td>"
            f"<td>{pct(r['prob_loss_10'], 0, False)}</td>"
            f"<td>{pct(r['max_drawdown']['p50'], 0, False)}</td>"
            f"<td>{pct(r['max_drawdown']['p95'], 0, False)}</td></tr>"
        )
    return f"<table><thead>{head}</thead><tbody>{''.join(rows)}</tbody></table>"


def asset_table(results, assets):
    head = "<tr><th>Scenario</th>" + "".join(f"<th>{esc(a['label'])}</th>" for a in assets) + "</tr>"
    rows = []
    for r in results:
        cells = []
        for a in assets:
            v = r["asset_median_return"][a["id"]]
            alpha = min(abs(v) / 0.25, 1) * 0.55
            bg = f"rgba(180,35,24,{alpha:.2f})" if v < 0 else f"rgba(6,118,71,{alpha:.2f})"
            cells.append(f"<td style='background:{bg}'>{pct(v)}</td>")
        rows.append(f"<tr><td>{esc(r['name'])}</td>{''.join(cells)}</tr>")
    return f"<table class='heat'><thead>{head}</thead><tbody>{''.join(rows)}</tbody></table>"


def build(data, summary_md):
    results = data["results"]
    meta = data.get("meta", {})
    portfolio = data["portfolio"]
    assets = data["market"]["assets"]
    y_lo = min(min(r["fan"]["p5"]) for r in results) - 0.02
    y_hi = max(max(r["fan"]["p95"]) for r in results) + 0.02

    weights = " · ".join(
        f"{esc(a['label'])} {portfolio['weights'].get(a['id'], 0) * 100:.0f}%"
        for a in assets if portfolio["weights"].get(a["id"], 0) > 0
    )
    fans = "".join(
        f"<figure><figcaption><b>{esc(r['name'])}</b><span>{esc(r['description'])}</span></figcaption>{fan_chart(r, y_lo, y_hi)}</figure>"
        for r in results
    )
    total_paths = sum(r["paths"] for r in results)
    summary_label = "Analyst summary" if meta.get("summary_source") == "agent" else "Summary (rule-based)"

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Weekly stress test · {esc(meta.get('run_date', ''))}</title>
<style>
:root {{ --ink:{PALETTE['ink']}; --muted:{PALETTE['muted']}; --grid:{PALETTE['grid']}; --soft:{PALETTE['soft']}; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; color:var(--ink); background:#fff; }}
main {{ max-width:1080px; margin:0 auto; padding:40px 28px 64px; }}
header {{ border-bottom:1px solid var(--grid); padding-bottom:18px; margin-bottom:26px; }}
.eyebrow {{ text-transform:uppercase; letter-spacing:.08em; font-size:12px; color:var(--muted); font-weight:600; }}
h1 {{ margin:6px 0 6px; font-size:30px; letter-spacing:-.01em; }}
h2 {{ font-size:18px; margin:38px 0 12px; }}
.meta {{ color:var(--muted); font-size:13.5px; }}
.summary {{ background:var(--soft); border-radius:10px; padding:6px 22px; }}
.summary h2 {{ margin-top:16px; font-size:14px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); }}
svg {{ width:100%; height:auto; display:block; }}
svg .axis {{ font-size:11px; fill:{PALETTE['muted']}; }}
svg .label {{ font-size:13px; fill:{PALETTE['ink']}; font-weight:600; }}
svg .small {{ font-size:11.5px; fill:{PALETTE['muted']}; }}
svg .neg {{ fill:{PALETTE['neg']}; }}
.legend {{ font-size:12.5px; color:var(--muted); margin-top:4px; }}
.grid {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(310px,1fr)); gap:18px; }}
figure {{ margin:0; border:1px solid var(--grid); border-radius:10px; padding:12px 12px 6px; }}
figcaption b {{ display:block; font-size:14px; }}
figcaption span {{ display:block; font-size:12.5px; color:var(--muted); min-height:38px; }}
table {{ width:100%; border-collapse:collapse; font-size:13.5px; font-variant-numeric:tabular-nums; }}
th {{ text-align:right; font-weight:600; color:var(--muted); font-size:12px; padding:8px 10px; border-bottom:1px solid var(--grid); vertical-align:bottom; }}
td {{ text-align:right; padding:8px 10px; border-bottom:1px solid var(--grid); }}
th:first-child, td:first-child {{ text-align:left; font-weight:600; color:var(--ink); }}
td.neg {{ color:{PALETTE['neg']}; }} td.pos {{ color:{PALETTE['pos']}; }}
.scroll {{ overflow-x:auto; }}
.note {{ font-size:12.5px; color:var(--muted); margin-top:40px; border-top:1px solid var(--grid); padding-top:14px; }}
</style></head><body><main>
<header>
  <div class="eyebrow">Weekly portfolio stress test</div>
  <h1>{esc(portfolio.get('name', 'Portfolio'))}</h1>
  <div class="meta">Run {esc(meta.get('run_date', ''))} · {len(results)} scenarios · {total_paths:,} simulated one-year paths · ran on {esc(meta.get('backend', 'local'))}</div>
  <div class="meta">{weights} · rebalanced every {portfolio.get('rebalance_weeks', 13)} weeks</div>
</header>

<section class="summary"><h2>{summary_label}</h2>{md_to_html(summary_md)}</section>

<h2>One-year return range by scenario</h2>
{range_chart(results)}
<div class="legend">Thin line: 5th–95th percentile of outcomes. Box: middle half (25th–75th). Dark tick: median.</div>

<h2>Key risk numbers</h2>
<div class="scroll">{metrics_table(results)}</div>

<h2>How the year unfolds</h2>
<div class="grid">{fans}</div>
<div class="legend">Portfolio value over 52 weeks. Light band: 5th–95th percentile, dark band: 25th–75th, line: median. All panels share the same scale.</div>

<h2>Median one-year return by asset</h2>
<div class="scroll">{asset_table(results, assets)}</div>

<p class="note">Scenario models are illustrative assumptions, not forecasts. Returns are simulated with fat-tailed (Student-t) weekly shocks,
scenario-specific shifts in drift, volatility and correlation, and optional one-off jumps. Results ignore taxes, fees and trading costs.
This report is for research and discussion only and is not investment advice.</p>
</main></body></html>"""


def main():
    p = argparse.ArgumentParser()
    p.add_argument("results")
    p.add_argument("output")
    p.add_argument("--summary")
    args = p.parse_args()
    with open(args.results) as f:
        data = json.load(f)
    if args.summary:
        with open(args.summary) as f:
            summary = f.read()
        data.setdefault("meta", {})["summary_source"] = "agent"
    else:
        summary = auto_summary(data)
    with open(args.output, "w") as f:
        f.write(build(data, summary))
    print(args.output)


if __name__ == "__main__":
    main()
