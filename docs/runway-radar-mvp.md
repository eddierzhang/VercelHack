# Runway Radar: MVP

Dec 13, 2026 · Live version: https://claude.ai/artifact/7cgXn6uM8uvo5orpTF3c1j

## Pitch

Every Monday, Runway Radar tells an AI startup what its competitors changed last week and what each change does to its runway, with the reasoning shown step by step.

- **Who it's for:** founders and operators at AI startups, plus the investors who ask them "what if a frontier lab ships this?"
- **Recurring task it replaces:** checking competitors' pricing pages, changelogs and funding news by hand, then guessing at the impact in a spreadsheet.
- **What it produces each week:** a short brief with a list of competitor changes, a cause-and-effect chain for each one that matters (change → our response → margin or growth → runway in months), and one recommended question for the team.
- **Success for the MVP:** given a startup profile and three real competitors, a judge can trigger a run, see at least one real change detected, and read its runway impact in under a minute.

## Demo input and expected result

The demo uses a made-up startup against three real competitors, and reads only the competitors' public pages. All numbers below are illustrative until the engine runs.

**Sample input (`profile.json`)**

- Startup: "Notewell", an AI meeting-notes tool (fictional).
- Monthly recurring revenue: $120k, growing 8% a month.
- Gross margin: 62%, with inference at 28% of revenue.
- Net burn: $310k a month, cash: $4.2M, so baseline runway is about 14 months.
- Competitors: three real meeting-notes products, each with a pricing page URL and a changelog URL.

**Expected result (one weekly brief)**

- *Detected:* Competitor B cut its Pro plan from $20 to $14 per seat (−30%), with a link to the page and the before/after text.
- *Chain:* we match half the cut on new deals → average price per seat −15% → revenue growth slows from 8% to 6.5% a month → net burn is about $25k a month higher by month 6 → **runway falls from 14 to about 12 months**.
- *Likely next move:* Competitor A, medium confidence: automatic action-item sync within 90 days. If it ships, runway falls to about 11 months.
- *Question for the team:* "Do we match on price, or hold and compete on accuracy?"

For the judges, keep a recorded copy of last week's pages, so a price change is guaranteed to show up even if no competitor changes anything today.

## Scope

The MVP covers one startup, three competitors, three signal types and five scenario chains. Anything that needs guessing at private numbers stays out.

| In the MVP | Cut for now |
| --- | --- |
| Signals from public pages: pricing, changelog, funding news | Hiring data, social posts, app store reviews |
| One startup profile you type in | Connecting live finance tools (Stripe, accounting) |
| Five cause-and-effect chains with editable assumptions, plus up to three predictions per competitor | Monte Carlo on our own numbers (add after the hackathon) |
| Weekly schedule plus a "run now" button | Agent-based market-share simulation |
| One brief per week on a web page, linked from a Board card | Email and Slack delivery |
| Each competitor as a card on Vercel Board, signals as tasks | Estimates of competitors' revenue or burn; predictions from job postings |
| Factory Droid turns "add competitor" and "add chain" tasks into PRs | Multi-startup accounts and login |

## Architecture

Two loops share one repo. Every week, the eve agent runs the brief. Whenever someone files a task, a Droid changes what the agent watches.

```mermaid
flowchart LR
  board["Vercel Board<br/>A card per competitor<br/>Run now, approve, results"] <--> eve["eve agent<br/>Monday schedule, tools<br/>Waits for approval"]
  eve <--> gw["AI Gateway<br/>Spots real page changes<br/>Predicts, writes the brief"]
  eve -->|fetch pages, run chains| sbx["Vercel Sandbox<br/>A box per competitor fetch<br/>Runs the runway chains"]
  sbx --> blob["Vercel Blob<br/>Weekly page snapshots<br/>Published briefs"]
  board -->|new task| droid["Factory Droid<br/>Adds competitors and<br/>chain rules as PRs"]
  droid -->|pull request| repo["Repo and Vercel deploy<br/>A merged PR ships a<br/>new agent version"]
  repo -->|deploy| eve
```

The weekly loop runs across the top two rows: Board triggers eve, eve fetches pages and runs chains in Sandbox, AI Gateway reads the changes and writes the brief, and Blob stores the results. The change loop runs down the left: a Board task goes to a Droid, the Droid opens a PR, and the merge deploys a new agent version.

## Data model

Four JSON files in the agent's workspace hold everything. Each competitor field is marked `public` or `assumed`, so the brief never presents a guess as a fact.

| File | Holds | Key fields |
| --- | --- | --- |
| `profile.json` | Our startup | MRR, monthly growth, churn, gross margin, inference share of revenue, net burn, cash |
| `competitors.json` | One entry per competitor | name, pricing URL, changelog URL, news query, last price per plan, last funding (each with `source: public` or `assumed`) |
| `signals/<date>.json` | What changed this week | competitor, type (price, launch, funding), before, after, source URL, snapshot hash |
| `chains.json` | Cause-and-effect rules | trigger type, steps, assumptions with defaults (for example "we match 50% of a price cut") |

Page snapshots are stored in Vercel Blob as `snapshots/<competitor>/<date>.txt`. A signal is a meaningful difference between two snapshots, judged by the model, not a raw text diff.

## Weekly workflow

A run takes seven steps and ends with one brief. Only publishing needs a person.

1. **Trigger.** The eve schedule fires Monday 07:00 PT. The Board "Run now" task triggers the same session for the demo.
2. **Snapshot.** One Vercel Sandbox per competitor fetches its pricing page, changelog and news results. Each sandbox saves cleaned text to Blob.
3. **Detect.** The agent compares each new snapshot with last week's, through AI Gateway. It records only real changes, such as a price, a plan, a launch or a round, each with its source URL.
4. **Chain.** For each signal, the matching rule in `chains.json` runs in a sandbox. It starts from `profile.json` and outputs each step's number and the new runway.
5. **Predict.** The agent reads each competitor's last 8 weeks of signals and writes up to three predictions. Each one gets an if-it-ships chain run, and last week's open predictions are marked as came true, missed or still open.
6. **Brief.** The agent writes the brief: what changed, the chain for each change, the biggest runway hit first, likely next moves, and one question for the team. It also builds the HTML page.
7. **Approve and publish.** Publishing waits for approval on the Board card. After approval, the page goes live and its link and the runway change are posted to the competitor's card.

When nothing changed, the run posts "No material changes; runway unchanged at N months" and stops after step 3.

## Scenario engine

Runway is a month-by-month cash projection. Each chain changes one or two inputs and reruns it, so every result traces back to a stated assumption.

Each month, revenue grows, gross profit is revenue times margin, and cash falls by operating costs minus gross profit. Runway is the first month cash goes below zero (capped at 36).

```latex
\text{cash}_{t+1} = \text{cash}_t - \left(\text{opex} - \text{MRR}_t \cdot m\right), \quad \text{MRR}_{t+1} = \text{MRR}_t \,(1 + g - c)
```

In this formula, m is gross margin, g is monthly growth and c is monthly churn.

| Trigger | Chain | Default assumptions (editable) |
| --- | --- | --- |
| Competitor cuts price | match part of the cut → lower price per seat → slower growth | match 50% of the cut; growth falls 1 point per 10% cut |
| Competitor launches our core feature | more lost deals → lower growth, higher churn | growth −2 points; churn +1 point for 6 months |
| Competitor raises a large round | more spent on sales → tougher deals | growth −1 point from month 3 |
| Model prices fall (from provider pages) | inference cost falls → margin rises, but rivals can cut prices too | inference share −40%; half passed on as price cuts |
| Frontier lab ships the feature (manual trigger) | demand shock | growth −4 points, churn +2 points for 6 months |

The defaults are starting points, not research. The brief always prints the assumptions it used, and the team can edit them on the Board card.

## Predictions

Each week, the agent predicts up to three things each competitor is likely to ship in the next 90 days. It reruns the matching chain to show what each one would do to our runway if it shipped.

A prediction is a short structured record, and the brief shows all of it:

- **Prediction:** what they may ship, in one line.
- **Evidence:** two or more public signals with links, such as changelog entries pointing one way, a new funding round, or a launch teased in their news.
- **Confidence:** low, medium or high, with one sentence of reasoning. There are no percentages, because the evidence can't support that precision.
- **If it ships:** the chain it triggers and the runway change. This shows the impact if it happens, not a probability-weighted average.
- **What would change our mind:** the signal that would raise or lower confidence next week.

**Example (illustrative):** Competitor A shipped three calendar features in six weeks and announced a Series B. Prediction: automatic action-item sync with project tools within 90 days, medium confidence. If it ships, the "launches our core feature" chain cuts runway from 14 to about 11 months.

**Keeping it honest**

- Every prediction is saved with its date to `predictions.json`. The brief shows a running scorecard of predictions that came true, missed or are still open, so the team can judge how far to trust them.
- Predictions use only public evidence and are labeled as speculation. They never state what a competitor "is building" as fact.
- Job postings are the strongest evidence for what a company will ship next. They're out of scope for the MVP and are the first signal to add afterwards.

**Build cost:** about 30 minutes inside step 4. It's one more model call per competitor with a fixed output schema, and it reuses the existing chains. If time runs short, cut it first.

## The weekly brief

The brief is one web page that fits on a laptop screen without scrolling past the first chain. It has six parts, top to bottom:

1. **Headline:** the runway figure this week against last week, such as "Runway 12 months (−2) after Competitor B's price cut."
2. **What changed:** one row per signal, with the competitor, the change, the date, a source link, and the label `public`.
3. **Chains:** one horizontal chain per signal, a box per step with its number. The step with the biggest effect is highlighted.
4. **Likely next moves:** the predictions, sorted by runway impact if they ship, each with its confidence and evidence links, followed by the scorecard of past predictions.
5. **Assumptions used:** each default the chains relied on, so the reader can argue with it.
6. **Question for the team:** one sentence written by the agent, never a recommendation to cut prices or hire.

The page is built by `agent/sandbox/workspace/build_brief.py` as one self-contained HTML file. `examples/sample-brief.html` shows the demo output.