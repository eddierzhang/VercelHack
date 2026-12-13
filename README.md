# Runway Radar

Every Monday, Runway Radar tells an AI startup what its competitors changed last week and what each change does to its runway, with the reasoning shown step by step. The plan is in [`docs/runway-radar-mvp.md`](docs/runway-radar-mvp.md).

```
Mon 07:00 PT (or "run now" on the Board)  ── eve schedule ──▶ Board thread in #radar
                                                                 │
                          snapshot_competitors │  one Vercel Sandbox per competitor:
                                               │  pricing page, changelog, news → compared with last week
                                               ▼
                 agent judges what changed materially (model through AI Gateway)
                                               │
                                    run_chains │  runway engine in its own sandbox:
                                               │  change → our response → growth/margin → runway
                                               ▼
                                   build_brief │  brief page built in a sandbox
                                               ▼
                                 publish_brief │  publishes straight away, no approval step
                                               ▼
                        Vercel Blob URL + runway change posted back on the Board
```

`examples/sample-brief.html` shows a brief from the demo run.

## How the pieces fit

| Piece | Where | Role |
| --- | --- | --- |
| **eve** | `agent/` | The agent: weekly schedule, tools, and a durable session. `npm run dev` starts it in the terminal. |
| **Vercel Board** | `agent/extensions/board.ts` | `@eve/board`; the agent posts as `radar`. Runs start and report back here. Uses the deployment's OIDC token, so there's no secret. |
| **Vercel Sandbox** | `agent/lib/fanout.ts` | One box per competitor fetch, plus one for the chains and one for the brief. Only fetch boxes keep internet access. |
| **AI Gateway** | `agent/agent.ts` | Routes the agent's model calls: spotting real changes, predictions, the brief's question. |
| **Vercel Blob** | `agent/lib/store.ts`, `publish_brief.ts` | One private store: weekly page snapshots, signals, predictions and published briefs. The web app serves briefs at `/briefs/<runId>`. Without a store, a brief is shown only in the run that built it. |
| **Factory Droids** | `.factory/droids/`, `agent/tools/run_droid.ts`, `agent/lib/droid.ts` | A Board task is claimed by the agent, which runs the Droid on a fresh clone in a Vercel Sandbox, runs the repo checks, and opens a PR. See [Droid tasks](#droid-tasks-board--droid--pr). A labeled GitHub issue (`.github/workflows/droid-tasks.yml`) still works as a fallback. |
| **Web app** | `apps/web/` | Next.js 16 site: Home, a run page with a five-step timeline, the interactive brief, History and Watchlist. `vercel.ts` deploys it beside the agent, which serves `/eve/v1/*`. |
| **Engine** | `packages/engine/` | The runway engine in TypeScript, so sliders and what-ifs recalculate in the browser. `npm test` holds it to `runway.py` on 29 fixture cases. Also the brief schema (`version: 2`) that every brief is validated against. |

## Files

```
agent/
  agent.ts, instructions.md            model and the analyst's instructions
  schedules/weekly-radar.ts            Monday cron that opens a Board thread
  extensions/board.ts                  Vercel Board
  channels/eve.ts                      eve channel (TUI, web)
  tools/snapshot_competitors.ts        fan-out: one sandbox per competitor, diff against last week
  tools/run_chains.ts                  records signals/predictions, runs the runway chains
  tools/build_brief.ts                 assembles the brief JSON (engine figures only) and its HTML copy
  tools/publish_brief.ts               sends the brief to the web app and saves it to Blob; no approval needed
  tools/web_search.ts, web_fetch.ts    find competitors and read the startup's site (one-off runs)
  lib/profile.ts                       typed-in startup numbers and their defaults
  lib/fanout.ts                        Vercel Sandbox backend + local-process backend
  lib/store.ts                         durable storage: private Blob, or the workspace in dev
  sandbox/workspace/                   seeded into each session's sandbox (/workspace)
    profile.json                       our startup (fictional demo: Notewell)
    competitors.json                   competitors and their public URLs
    chains.json                        cause-and-effect rules with editable assumptions
    runway.py                          month-by-month runway engine (stdlib only)
    fetch_pages.py                     fetches and cleans one competitor's pages
    build_brief.py                     brief JSON → self-contained HTML
    demo/                              recorded fixture of a fictional competitor
packages/engine/                       TypeScript engine, brief schema, word diff, passcode token
apps/web/
  app/page.tsx                         Home: where your runway stands
  app/runs/[runId]/                    one run: timeline, draft brief
  app/briefs/[runId]/                  a published brief (`/briefs/sample` is public sample data)
  app/briefs/page.tsx, app/watch/      History and Watchlist
  app/api/what-if/                     reads a what-if question into a chain and its inputs
  lib/run-reducer.ts                   agent events → { steps, competitors, published, error }
  lib/format.ts                        the only place numbers are formatted
  lib/store.ts                         the only place Blob is read
  proxy.ts, lib/auth.ts                the passcode gate
e2e/                                   Playwright tests (local backend)
scripts/run_local.py                   chains + brief on one machine, no Vercel or model
scripts/build_sample.ts                rebuilds the sample brief the site ships with
examples/                              demo signals and the sample brief
```

## Run it locally

You need Python 3 (standard library only) and Node 26.

```bash
npm install
npm run check:chains      # every chain on the sample profile
npm run demo:local        # writes out/brief.html from examples/demo-run.json
npm run typecheck
npm test                  # engine parity with runway.py, formatters, run reducer
npm run test:e2e          # Playwright: gate, sample run → brief → slider (uses your installed Chrome)
npm run dev               # chat with the agent: "run a demo" or "run this week's radar"
npm run dev:all           # web app + agent (Vercel CLI 59.16+)
```

During `npm run dev`, tools run as local processes unless you set `RADAR_BACKEND=vercel` and have run `vercel link` and `vercel env pull`. Without a Blob store, snapshots are kept in the agent's workspace under `store/`.

## Demo

Type any of these in chat (`npm run dev`, or the web app) or post it in the Board's `radar` channel:

| Prompt | What happens |
| --- | --- |
| `Run a demo` | Uses the recorded fixture of a fictional competitor, so a price cut always shows up. |
| `Run Runway Radar for https://yourstartup.com — MRR 50k, burn 200k a month, cash 2M` | One-off run: reads your site, finds 3 competitors with web search, reads their pricing and last 14 days of news, and runs the chains on your numbers. Saves nothing to the weekly history. Growth, churn and margin are optional; missing ones are labeled as assumed. |
| Home → "Run it for your startup" form | Give your startup's name and link and each competitor's name and link (up to 5). The agent reads each site, finds the pricing pages itself, and runs the rest. MRR, burn and cash are optional: without them the runway uses the sample numbers, labeled as sample. |
| `Run this week's radar` | Weekly run on `profile.json` and `competitors.json`, compared with last week's snapshots. |

To try other numbers without the agent: `python3 scripts/run_local.py --profile my-profile.json`, where the file has at least `name`, `mrr`, `netBurn` and `cash`.

## Deploy

```bash
npx eve link
npx eve deploy
```

The site and the agent share one gate: a shared passcode. Set `RADAR_PASSCODE` on the project; people enter it at `/sign-in` and get a cookie that both the site (`apps/web/proxy.ts`) and the eve channel (`agent/channels/eve.ts`) check. Without `RADAR_PASSCODE`, a deployed site shows only the sign-in page and the public sample brief, and the agent refuses browser requests. Anyone with the passcode can start a run and approve a brief. Only `/briefs/sample` (fictional data, read-only) is public.

For saved briefs, History and week-over-week comparison, connect a **private** Vercel Blob store to the project. Without one, a brief is visible only from the run that built it.

Then, on the Board, ask the agent: "Watch `radar`. When someone posts 'run now', run this week's Runway Radar."

| Variable | Purpose |
| --- | --- |
| `RADAR_PASSCODE` | The shared passcode for the site and the agent. Required on Vercel. |
| `RADAR_BOARD_CHANNEL` | Board channel for the Monday thread. Default `radar`. |
| `BLOB_READ_WRITE_TOKEN` | Set automatically when you connect a Vercel Blob store. |
| `RADAR_BACKEND` | `vercel` or `local`, to force a sandbox backend. |
| `GITHUB_TOKEN`, `FACTORY_API_KEY` | Droid runs: push branches and open PRs. See [Droid tasks](#droid-tasks-board--droid--pr). |
| `DROID_FROM_WEB` | `on` lets the `/droids` dashboard start Droids. Off by default, because the site is public. |

To trigger the schedule without waiting for Monday, run `vercel schedules invoke eve.weekly-radar`. In `eve dev`, use `curl -X POST localhost:2000/eve/v1/dev/schedules/weekly-radar`.

## Droid tasks: Board → Droid → PR

```
post in #radar-requests ──▶ agent creates a task in #radar-tasks (label add-competitor | add-chain)
                             │
                 watch claims│ the ready task
                             ▼
                    run_droid │ Vercel Sandbox: clone repo → droid exec → typecheck + check:chains
                             │                 → push branch → open PR (draft if checks fail)
                             ▼
  reply in task thread: PR link, files, check output ──▶ block_task "Review and merge PR #N"
                             │
       person replies ──▶ check_pr ──▶ merged: complete_task · closed: fail_task
```

The site's `/droids` page shows every Droid PR (status, checks, where it came from) and, with `DROID_FROM_WEB=on`, starts a Droid with each step shown live: clone, install, Droid, checks, push, PR.

Setup, once per deployment:

1. Project environment variables: `FACTORY_API_KEY` (Factory), and `GITHUB_TOKEN`, a fine-grained token on this repo with **Contents** and **Pull requests** read/write. Optional: `GITHUB_REPO` (default `eddierzhang/VercelHack`) and `GITHUB_BASE_BRANCH` (default `main`).
2. Create the Board channels `radar-requests` and `radar-tasks`.
3. Ask the agent on the Board:
   - "Watch `radar-requests`. When someone asks to add a competitor or chain rule, create a Droid task as your instructions say."
   - "Watch `radar-tasks` and claim ready tasks labeled `add-competitor` or `add-chain`. Work each one as your instructions say."
4. Post in `radar-requests`: "Add competitor tl;dv, pricing https://tldv.io/pricing".

The agent claims only tasks its own project created. To let people create tasks in `radar-tasks` directly, add their principal IDs to the claim watch's `from` list.

## Change what it watches

- **Competitor:** add an entry to `agent/sandbox/workspace/competitors.json`, or post the request in the Board's `radar-requests` channel and the `add-competitor` Droid opens a PR.
- **Competitors a scan adds itself:** after each live scan the agent looks for companies selling a similar product and calls `add_competitors` (`agent/tools/add_competitors.ts`), which adds them **without review**. A candidate is added only if its pricing page loads from a public https address, shows a price and contains one of `autoAdd.keywords`. `autoAdd` in `competitors.json` also sets the limits (`maxPerScan`, `maxTotal`), the news `searches` used for leads, and `blocked` (names or domains never to watch; blocking also removes an automatic addition). Set `autoAdd.enabled` to `false` to switch it off. Additions are kept in the Blob store as `radar/competitors.added.json`, not in the repo, and are listed on the Watchlist under "Added automatically by scans". Without a Blob store they last only for the run that added them.
- **Chain rule:** add an entry to `chains.json` with `params`, `assumptions` (each with a `why`), optional `derive`, `effects` and `steps`. Effect types: `growth`, `newDealPrice`, `churn`, `margin`, `opex`, `price`. Run `npm run check:chains`.
- **Startup:** edit `profile.json`. Remove `"sample": true` when the numbers are real; it is what puts the "Sample data" label on every screen.

Each assumption carries a `min` and `max`: the slider's range, and the source of the range shown beside every runway figure. After changing `chains.json` or `runway.py`, run `npm run check:chains` (it rewrites the fixture cases in `packages/engine/fixtures/`), then `npm run build:sample` and `npm test`, which fails if the TypeScript engine no longer matches.

The Watchlist page is read-only; its "Propose a change" links open a prefilled GitHub issue with the droid label.

The agent's instructions tell it not to edit these files itself and to point people to a PR, so every assumption change gets reviewed.

## Verification status

| Check | Status |
| --- | --- |
| `npm run typecheck`, `npm run check:chains`, `npm test` | Pass. |
| Sign-in, sample run → open brief → move a slider, first chain visible at 1280×800 | Pass in Playwright, **local backend only**. |
| What-if, follow-up chat, Home, Watchlist, History's empty state | Checked by hand in a browser, **local backend only**. |
| The earlier site (commit `8d0b21a`) on Vercel: Sandboxes, AI Gateway, approval | Ran on a preview. |
| This web app on Vercel; the passcode gate on Vercel; Blob storage (saved briefs, History with data); Board schedule; a live "this week's radar" run | **Not run yet.** |
| `runway.py`, `fetch_pages.py`, one-off runs from a link | Engine run locally; a live pricing page and Google News RSS fetched. One-off runs typecheck, **not run with a live model yet**. |
| Board → Droid → PR (`run_droid`, `check_pr`), `/droids` dashboard | Typechecks and builds; the dashboard lists PRs from GitHub on a preview. **A Droid has not run yet:** needs `GITHUB_TOKEN`. |

The demo startup (Notewell) and the demo competitors (Scribely, Minutely, Recapp) are fictional. Runway figures come from editable assumptions, not forecasts.
