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
| **Factory Droids** | `.factory/droids/`, `.github/workflows/droid-tasks.yml` | Add competitors and chain rules as PRs. Today they start from a GitHub issue labeled `droid:add-competitor` or `droid:add-chain`; starting them from a Board task is next. Needs the `FACTORY_API_KEY` repo secret. |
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
  app/company/                         "Your numbers": enter your own startup's figures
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

To trigger the schedule without waiting for Monday, run `vercel schedules invoke eve.weekly-radar`. In `eve dev`, use `curl -X POST localhost:2000/eve/v1/dev/schedules/weekly-radar`.

## Change what it watches

- **Competitor:** add an entry to `agent/sandbox/workspace/competitors.json`, or file a task for the `add-competitor` droid.
- **Competitors a scan adds itself:** after each live scan the agent looks for companies selling a similar product and calls `add_competitors` (`agent/tools/add_competitors.ts`), which adds them **without review**. A candidate is added only if its pricing page loads from a public https address, shows a price and contains one of `autoAdd.keywords`. `autoAdd` in `competitors.json` also sets the limits (`maxPerScan`, `maxTotal`), the news `searches` used for leads, and `blocked` (names or domains never to watch; blocking also removes an automatic addition). Set `autoAdd.enabled` to `false` to switch it off. Additions are kept in the Blob store as `radar/competitors.added.json`, not in the repo, and are listed on the Watchlist under "Added automatically by scans". Without a Blob store they last only for the run that added them.
- **Chain rule:** add an entry to `chains.json` with `params`, `assumptions` (each with a `why`), optional `derive`, `effects` and `steps`. Effect types: `growth`, `newDealPrice`, `churn`, `margin`, `opex`, `price`. Run `npm run check:chains`.
- **Startup:** enter your figures on the site's **Your numbers** page. They are kept in a cookie in that browser, the site's baseline runway follows them, and a live run started from that browser passes them to the agent (`set_profile`). The Monday schedule and Board runs still use `profile.json`: edit it to change the default. Remove `"sample": true` when the numbers are real; it is what puts the "Sample data" label on every screen.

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

The demo startup and the demo competitor (Scribely) are fictional. Runway figures come from editable assumptions, not forecasts.
