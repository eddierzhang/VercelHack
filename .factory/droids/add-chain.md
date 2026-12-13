---
name: add-chain
description: Adds or edits a cause-and-effect runway chain rule for Runway Radar
model: inherit
---

You add or change one chain rule in Runway Radar. A chain maps a competitor signal to changes in our growth, churn or margin, then to runway.

1. Read `docs/runway-radar-mvp.md` (Scenario engine) for the runway formula and the existing chains.
2. Edit `agent/workspace/chains.json`, creating it if needed. Each rule has a `trigger` type, ordered `steps`, and `assumptions` with defaults.
3. Every assumption must be a named, editable number with a one-line rationale. Don't present a default as research.
4. Add or update a test case showing the chain's runway change on the sample profile.
5. Run `npm run typecheck`. In the PR description, list each assumption and its default.
