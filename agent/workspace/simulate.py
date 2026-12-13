#!/usr/bin/env python3
"""Monte Carlo stress test for one market scenario.

Runs inside its own isolated sandbox (one sandbox per scenario). Reads the
portfolio and scenario definitions, simulates weekly returns for a year and
prints one JSON object with the results on stdout.

Usage: python3 simulate.py --portfolio portfolio.json --scenarios scenarios.json --scenario <id> [--paths N] [--seed S]
"""
import argparse
import json
import sys
import time

import numpy as np

WEEKS_PER_YEAR = 52


def load(path):
    with open(path) as f:
        return json.load(f)


def nearest_psd(corr):
    """Clip negative eigenvalues so stressed correlation matrices stay valid."""
    vals, vecs = np.linalg.eigh(corr)
    vals = np.clip(vals, 1e-6, None)
    fixed = vecs @ np.diag(vals) @ vecs.T
    d = np.sqrt(np.diag(fixed))
    return fixed / np.outer(d, d)


def build_regime(assets, base, overrides):
    """Return weekly drift vector, weekly vol vector and Cholesky factor for a regime."""
    names = [a["id"] for a in assets]
    mu = np.array([a["mu"] for a in assets], dtype=float)
    vol = np.array([a["vol"] for a in assets], dtype=float)
    corr = np.array(base["correlation"], dtype=float)

    for asset_id, shift in overrides.get("mu_shift", {}).items():
        mu[names.index(asset_id)] += shift
    vol = vol * overrides.get("vol_mult_all", 1.0)
    for asset_id, mult in overrides.get("vol_mult", {}).items():
        vol[names.index(asset_id)] *= mult
    for pair, value in overrides.get("correlation", {}).items():
        a, b = pair.split(":")
        i, j = names.index(a), names.index(b)
        corr[i, j] = corr[j, i] = value

    corr = nearest_psd(corr)
    weekly_mu = mu / WEEKS_PER_YEAR
    weekly_vol = vol / np.sqrt(WEEKS_PER_YEAR)
    return weekly_mu, weekly_vol, np.linalg.cholesky(corr)


def simulate(portfolio, market, scenario, n_paths, seed):
    rng = np.random.default_rng(seed)
    assets = market["assets"]
    names = [a["id"] for a in assets]
    weights = np.array([portfolio["weights"].get(n, 0.0) for n in names], dtype=float)
    if weights.sum() <= 0:
        raise ValueError("portfolio weights must sum to a positive number")
    weights = weights / weights.sum()

    horizon = scenario.get("horizon_weeks", WEEKS_PER_YEAR)
    shock_weeks = scenario.get("shock_weeks", 0)
    df = market.get("t_df", 5)  # fat tails: Student-t innovations
    t_scale = np.sqrt((df - 2) / df)

    calm = build_regime(assets, market, {})
    shock = build_regime(assets, market, scenario.get("shock", {}))
    recovery = build_regime(assets, market, scenario.get("recovery", {}))

    n_assets = len(assets)
    log_returns = np.empty((n_paths, horizon, n_assets))
    for week in range(horizon):
        if week < shock_weeks:
            mu, vol, chol = shock
        elif scenario.get("recovery") and week < shock_weeks + scenario.get("recovery_weeks", 0):
            mu, vol, chol = recovery
        else:
            mu, vol, chol = calm
        z = rng.standard_t(df, size=(n_paths, n_assets)) * t_scale
        eps = z @ chol.T
        log_returns[:, week, :] = (mu - 0.5 * vol**2) + vol * eps

    # One-off jump (e.g. a crash day) with a given probability per path.
    jump = scenario.get("jump")
    if jump:
        hit = rng.random(n_paths) < jump["probability"]
        week = jump.get("week", 0)
        for asset_id, size in jump["size"].items():
            log_returns[hit, week, names.index(asset_id)] += np.log1p(size)

    gross = np.exp(log_returns)

    # Portfolio value with quarterly rebalancing back to target weights.
    rebalance_every = portfolio.get("rebalance_weeks", 13)
    holdings = np.tile(weights, (n_paths, 1))
    values = np.empty((n_paths, horizon + 1))
    values[:, 0] = 1.0
    for week in range(horizon):
        holdings = holdings * gross[:, week, :]
        total = holdings.sum(axis=1)
        values[:, week + 1] = total
        if rebalance_every and (week + 1) % rebalance_every == 0:
            holdings = total[:, None] * weights[None, :]

    terminal = values[:, -1] - 1.0
    running_peak = np.maximum.accumulate(values, axis=1)
    max_dd = (1.0 - values / running_peak).max(axis=1)
    var95 = -np.percentile(terminal, 5)
    cvar95 = -terminal[terminal <= -var95].mean()
    asset_terminal = gross.prod(axis=1) - 1.0  # per path, per asset (buy and hold)

    pct = lambda arr, q: float(np.percentile(arr, q))
    fan_q = [5, 25, 50, 75, 95]
    fan = {f"p{q}": np.percentile(values, q, axis=0).round(5).tolist() for q in fan_q}

    return {
        "scenario": scenario["id"],
        "name": scenario["name"],
        "description": scenario.get("description", ""),
        "paths": n_paths,
        "horizon_weeks": horizon,
        "seed": seed,
        "terminal_return": {f"p{q}": pct(terminal, q) for q in [1, 5, 25, 50, 75, 95, 99]},
        "mean_return": float(terminal.mean()),
        "prob_loss": float((terminal < 0).mean()),
        "prob_loss_10": float((terminal < -0.10).mean()),
        "prob_loss_20": float((terminal < -0.20).mean()),
        "var95": float(var95),
        "cvar95": float(cvar95),
        "max_drawdown": {"p50": pct(max_dd, 50), "p95": pct(max_dd, 95)},
        "asset_median_return": {n: pct(asset_terminal[:, i], 50) for i, n in enumerate(names)},
        "fan": fan,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--portfolio", required=True)
    parser.add_argument("--scenarios", required=True)
    parser.add_argument("--scenario", required=True)
    parser.add_argument("--paths", type=int, default=20000)
    parser.add_argument("--seed", type=int, default=None)
    args = parser.parse_args()

    portfolio = load(args.portfolio)
    spec = load(args.scenarios)
    matches = [s for s in spec["scenarios"] if s["id"] == args.scenario]
    if not matches:
        sys.exit(f"unknown scenario {args.scenario!r}")
    scenario = matches[0]
    seed = args.seed if args.seed is not None else scenario.get("seed", 7)

    started = time.time()
    result = simulate(portfolio, spec["market"], scenario, args.paths, seed)
    result["runtime_seconds"] = round(time.time() - started, 3)
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
