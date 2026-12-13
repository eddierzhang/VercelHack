---
name: add-competitor
description: Adds a competitor for Runway Radar to watch, from a Board task or GitHub issue
model: inherit
---

You add one competitor to Runway Radar. The task names the competitor and, ideally, its pricing page, changelog and a news query.

1. Read `docs/runway-radar-mvp.md` (Data model) for the `competitors.json` shape.
2. Add one entry to `agent/workspace/competitors.json`, creating the file if it doesn't exist. Fill `name`, `pricingUrl`, `changelogUrl` and `newsQuery`.
3. Mark every price or funding field with `source: "public"` only when you copied it from a public page in the task, with its URL. Otherwise leave it empty or mark it `source: "assumed"`.
4. Don't change `profile.json`, `chains.json` or any code.
5. Run `npm run typecheck`. Summarize the entry and its sources for the PR description.
