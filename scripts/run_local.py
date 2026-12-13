#!/usr/bin/env python3
"""Run the Runway Radar pipeline on one machine, without Vercel or a model.

Takes the signals and predictions the agent would normally write (examples/demo-run.json),
runs the chains with runway.py in a scratch directory (standing in for a sandbox),
and builds the brief with build_brief.py.

Usage: python3 scripts/run_local.py [--run examples/demo-run.json] [--out out/]
"""
import argparse
import datetime as dt
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
WS = ROOT / "agent" / "sandbox" / "workspace"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--run", default=str(ROOT / "examples" / "demo-run.json"))
    p.add_argument("--out", default=str(ROOT / "out"))
    args = p.parse_args()
    run = json.loads(pathlib.Path(args.run).read_text())
    items = [{"id": x["id"], "trigger": x["trigger"], "params": x.get("params", {})}
             for x in run["signals"] + run.get("predictions", [])]

    with tempfile.TemporaryDirectory(prefix="sbx-chains-") as box:
        for name in ("runway.py", "profile.json", "chains.json"):
            shutil.copy(WS / name, box)
        pathlib.Path(box, "items.json").write_text(json.dumps(items))
        out = subprocess.run([sys.executable, "-I", "runway.py", "--profile", "profile.json", "--chains", "chains.json",
                              "--items", "items.json"], cwd=box, capture_output=True, text=True, check=True).stdout
    engine = json.loads(out)
    profile = json.loads((WS / "profile.json").read_text())

    brief = {
        "meta": {"runDate": dt.date.today().isoformat(), "startup": profile["name"],
                 "competitors": sorted({x["competitor"] for x in run["signals"]}), "demo": True},
        "baselineRunway": engine["baselineRunway"],
        "signals": run["signals"],
        "predictions": run.get("predictions", []),
        "results": engine["results"],
        "scorecard": run.get("scorecard", []),
        "question": run["question"],
    }
    outdir = pathlib.Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    (outdir / "brief.json").write_text(json.dumps(brief, indent=2))
    subprocess.run([sys.executable, "-I", str(WS / "build_brief.py"), str(outdir / "brief.json"), str(outdir / "brief.html")],
                   check=True, stdout=subprocess.DEVNULL)
    print(f"baseline runway {engine['baselineRunway']} months")
    for r in engine["results"]:
        print(f"  {r['id']:<24} {r['runwayBefore']} → {r['runwayAfter']} ({r['runwayDelta']:+})")
        for s in r["steps"]:
            print(f"      · {s}")
    print(f"brief: {outdir / 'brief.html'}")


if __name__ == "__main__":
    main()
