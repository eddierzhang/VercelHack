#!/usr/bin/env python3
"""Run the whole weekly workflow on one machine, without Vercel.

Each scenario runs as its own process in its own scratch directory, standing in
for one Vercel Sandbox per scenario. Results are combined and turned into the
HTML report, the same way the eve agent does it in production.

Usage: python3 scripts/run_local.py [--out out/] [--paths 20000] [--summary summary.md]
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKSPACE = ROOT / "agent" / "workspace"
FILES = ["simulate.py", "scenarios.json", "portfolio.json"]


def run_scenario(scenario_id, paths):
    with tempfile.TemporaryDirectory(prefix=f"sbx-{scenario_id}-") as box:
        for name in FILES:
            shutil.copy(WORKSPACE / name, box)
        proc = subprocess.run(
            [sys.executable, "simulate.py", "--portfolio", "portfolio.json",
             "--scenarios", "scenarios.json", "--scenario", scenario_id, "--paths", str(paths)],
            cwd=box, capture_output=True, text=True, timeout=600,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"{scenario_id} failed: {proc.stderr.strip()}")
        return json.loads(proc.stdout)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", default=str(ROOT / "out"))
    p.add_argument("--paths", type=int, default=20000)
    p.add_argument("--summary")
    args = p.parse_args()

    spec = json.loads((WORKSPACE / "scenarios.json").read_text())
    portfolio = json.loads((WORKSPACE / "portfolio.json").read_text())
    ids = [s["id"] for s in spec["scenarios"]]

    with cf.ProcessPoolExecutor() as pool:
        results = list(pool.map(run_scenario, ids, [args.paths] * len(ids)))

    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    combined = {
        "meta": {"run_date": dt.date.today().isoformat(), "backend": "local processes (one per scenario)"},
        "portfolio": portfolio,
        "market": spec["market"],
        "results": results,
    }
    (out / "results.json").write_text(json.dumps(combined))
    cmd = [sys.executable, str(WORKSPACE / "build_report.py"), str(out / "results.json"), str(out / "report.html")]
    if args.summary:
        cmd += ["--summary", args.summary]
    subprocess.run(cmd, check=True)
    for r in results:
        print(f"{r['name']:<18} median {r['terminal_return']['p50']:+.1%}  p5 {r['terminal_return']['p5']:+.1%}  "
              f"P(loss) {r['prob_loss']:.0%}  {r['runtime_seconds']}s")


if __name__ == "__main__":
    main()
