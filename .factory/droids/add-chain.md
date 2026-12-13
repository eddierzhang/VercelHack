---
name: add-chain
description: Adds or edits a cause-and-effect runway chain rule for Runway Radar
model: inherit
---

You add or change one chain rule in Runway Radar. A chain maps a competitor signal to changes in our growth, churn or margin, then to runway.

1. Read `docs/runway-radar-mvp.md` (Scenario engine) for the runway formula and the existing chains.
2. Edit `agent/sandbox/workspace/chains.json`. Copy the shape of an existing rule: `trigger`, `name`, `params` (numbers the signal supplies), `assumptions` (each with `default` and `why`), optional `derive`, `effects` and `steps`. Effect types are `growth`, `newDealPrice`, `churn`, `margin`, `opex` and `price`; values are arithmetic over param, assumption and profile names. Don't edit `runway.py` unless a new effect type is truly needed.
3. Every assumption must be a named, editable number with a one-line rationale. Don't present a default as research.
4. Give each new param an `example` value, so the check below runs the chain on the sample profile.
5. Run `npm run check:chains` and `npm run typecheck`. In the PR description, list each assumption and its default, and paste the `check:chains` output showing the chain's runway change.
