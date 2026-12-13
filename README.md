# Runway Radar

## Setup

| Piece | Where | Notes |
| --- | --- | --- |
| **eve** | `agent/` | The agent, its tools, schedule and channels. `npm run dev` starts it in the terminal. |
| **Web app** | `apps/web/` | Next.js 16 frontend (from VercelHack). `vercel.ts` deploys it beside the agent, which serves `/eve/v1/*`. |
| **Vercel Board** | `agent/extensions/board.ts` | `@eve/board`; the agent posts as `radar`. Uses the deployment's OIDC token, so there's no secret. After deploying, ask the agent to watch a channel. |
| **Vercel Sandbox** | `agent/lib/fanout.ts` | One sandbox per job. Set `STRESS_TEST_BACKEND=vercel` locally to use it instead of local processes. |
| **Factory Droids** | `.factory/droids/`, `.github/workflows/droid-tasks.yml` | Label a GitHub issue `droid:add-competitor` or `droid:add-chain` and a Droid opens a PR. Needs the `FACTORY_API_KEY` repo secret. |

```bash
npm install
npm run dev:all     # web app + agent (Vercel CLI 59.16+)
npm run dev         # agent only
npm run dev:web     # web app only
npx eve link && npx eve deploy
```

---

## Stress-test factory (starting point)

> **Next up:** this project is the starting point for Runway Radar. See the plan in [`docs/runway-radar-mvp.md`](docs/runway-radar-mvp.md).

Every Monday morning, this agent stress-tests a portfolio against six market scenarios and drafts a plain-language summary. It then builds an HTML report and asks in Slack for approval to publish it.

```
Mon 07:00 ET  ── eve schedule ──▶ Slack thread
                                     │
                     run_stress_test │  one Vercel Sandbox per scenario, in parallel
                                     │  (numpy installed, then network set to deny-all)
                                     ▼
              baseline · rate shock · recession · tech bubble · stagflation · flash crash
                                     │  results combined → runs/<runId>/results.json
                                     ▼
                  agent writes the summary (model called through AI Gateway)
                                     │
                        build_report │  report built in its own sandbox
                                     ▼
                      publish_report │  ⏸ waits for Approve in Slack
                                     ▼
                         Vercel Blob URL + 3 key numbers posted in the thread
```

`examples/sample-report.html` shows an example of the output.

## How the pieces fit

| Piece | Role |
| --- | --- |
| **eve** | The agent. It provides the weekly schedule, the Slack channel, a durable session that can wait days for approval, and the three tools. |
| **Vercel Sandbox** | Each scenario runs in its own microVM, and so does the report build. The simulation and the report scripts always run inside a box. |
| **AI Gateway** | Routes the agent's model calls (`agent/agent.ts`) and tracks what each weekly run costs. |
| **Factory Droids** (optional) | Maintains the simulation code and scenarios. See [Using Factory](#using-factory). |

## Files

```
agent/
  agent.ts, instructions.md      model and the analyst's instructions
  schedules/weekly-stress-test.ts  Monday cron that opens a Slack thread
  channels/slack.ts              Slack channel (approval buttons appear here)
  tools/run_stress_test.ts       fan-out: one sandbox per scenario
  tools/build_report.ts          renders the HTML report in a sandbox
  tools/publish_report.ts        uploads to Vercel Blob; always needs approval
  lib/fanout.ts                  Vercel Sandbox backend + local-process backend
  workspace/                     seeded into the agent's sandbox each session
    simulate.py                  Monte Carlo engine (fat tails, regimes, jumps, rebalancing)
    scenarios.json               market assumptions and the six scenarios
    portfolio.json               portfolio weights
    build_report.py              results → self-contained HTML report
scripts/run_local.py             whole pipeline on one machine, no Vercel needed
examples/                        sample summary and report
```

## Run it locally (no accounts needed)

You need Python 3 with numpy.

```bash
python3 scripts/run_local.py                       # writes out/report.html with a rule-based summary
python3 scripts/run_local.py --summary examples/sample-summary.md
```

Each scenario runs as a separate process in its own scratch directory, which stands in for one sandbox. A full run (6 × 20,000 paths) takes about 2 seconds.

To try the agent itself, you need Node 24+:

```bash
npm install
npm run typecheck
npm exec -- eve dev          # chat in the terminal and ask it to run the stress test
```

During `eve dev`, the tools use the local-process backend unless you set `STRESS_TEST_BACKEND=vercel` and have run `vercel link` and `vercel env pull`.

## Deploy

```bash
npx eve link
npx eve add channel/slack    # or set SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET for the portable channel
npx eve deploy
```

Project environment variables:

| Variable | Purpose |
| --- | --- |
| `STRESS_TEST_SLACK_CHANNEL` | Slack channel ID the Monday thread is posted to. |
| `BLOB_READ_WRITE_TOKEN` | Set automatically when you connect a Vercel Blob store to the project. |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` | Only if you use the portable Slack channel. |

To trigger the schedule without waiting for Monday, run `vercel schedules invoke eve.weekly-stress-test`. In `eve dev`, use `curl -X POST localhost:2000/eve/v1/dev/schedules/weekly-stress-test` instead.

Reports are uploaded as public blobs at `stress-tests/<runId>.html`. The URL is hard to guess, but anyone who has it can open the report. If the portfolio is sensitive, switch to private blobs.

## Change the portfolio or scenarios

- **Portfolio:** edit `agent/workspace/portfolio.json`. The weights are normalized to sum to 1.
- **Scenario:** add an entry to `scenarios.json`. Each entry can set:
  - `shock_weeks` with `shock` (`mu_shift` per asset as an annual drift change, `vol_mult`, `vol_mult_all`, and pairwise `correlation` overrides)
  - `recovery_weeks` with `recovery`
  - `jump` for a one-off move, with a `probability`, a `week`, and a `size` per asset

  New scenarios get their own sandbox automatically.

## Using Factory

Factory and eve split the work. The eve agent runs the report every week. A Droid maintains the code around it through normal PRs. Some example tickets you could assign to a Droid:

- "Add a 1970s-style stagflation scenario calibrated to 1973–74, with a test that the median US stock return is negative."
- "Add week-over-week comparison: load last week's `results.json` and show changes in the report."
- "Speed up sandbox startup by snapshotting a sandbox with numpy preinstalled and creating scenario sandboxes from it."

The agent's instructions tell it not to edit `scenarios.json` itself and to point people to a PR instead, so assumption changes always get reviewed.

## Verification status

| Check | Status |
| --- | --- |
| `simulate.py` and `build_report.py` | Run end to end (`scripts/run_local.py`). Report checked in a browser. |
| `lib/fanout.ts` local backend | Exercised directly: two scenarios run in parallel. |
| `npm run typecheck` | Passes. |
| `eve build` | Passes. All 3 tools, the schedule and the Slack channel are discovered. The offline check needed a temporary `modelContextWindowTokens` because the build machine couldn't reach AI Gateway. A normal online build needs nothing extra. |
| Vercel Sandbox backend, Blob upload, Slack approval, live model calls | **Not run yet.** These need a linked Vercel project and credentials. The Sandbox SDK calls were written against `@vercel/sandbox` 5.3 types and typecheck cleanly. |

Simulated scenarios are illustrative assumptions, not forecasts, and nothing here is investment advice.
