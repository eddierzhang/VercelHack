// Builds apps/web/data/sample-brief.json from examples/demo-run.json, the workspace files and
// the recorded demo pages. The numbers come from the TypeScript engine, which the parity test
// holds to runway.py. Run with `npm run build:sample` after changing any of those inputs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { assembleBrief } from "../packages/engine/brief.ts";
import { baselineOf, runItem } from "../packages/engine/engine.ts";
import { chainsFileSchema, profileSchema } from "../packages/engine/schemas.ts";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const workspace = "agent/sandbox/workspace/";

const profile = profileSchema.parse(JSON.parse(read(`${workspace}profile.json`)));
const { chains } = chainsFileSchema.parse(JSON.parse(read(`${workspace}chains.json`)));
const run = JSON.parse(read("examples/demo-run.json"));
const fixture = JSON.parse(read(`${workspace}demo/competitors.json`)) as {
  competitors: { id: string; name: string; pages: string[] }[];
};

const brief = assembleBrief({
  runId: "sample",
  runDate: run.signals[0].date,
  demo: true,
  profile,
  chains,
  baseline: baselineOf(profile),
  results: [...run.signals, ...run.predictions].map((x: { id: string; trigger: string; params: Record<string, number> }) =>
    runItem(profile, chains, { id: x.id, trigger: x.trigger, params: x.params }),
  ),
  // Source URLs look like demo/<competitorId>/<kind>.txt, which names the page each change came from.
  signals: run.signals.map((s: { sourceUrl: string }) => {
    const [, competitorId, pageKind] = s.sourceUrl.match(/^demo\/([^/]+)\/([^/.]+)\.txt$/) ?? [];
    return { ...s, competitorId, pageKind };
  }),
  predictions: run.predictions,
  pages: fixture.competitors.flatMap((c) =>
    c.pages.flatMap((kind) => {
      const previousText = read(`${workspace}demo/${c.id}/${kind}.previous.txt`);
      const currentText = read(`${workspace}demo/${c.id}/${kind}.current.txt`);
      if (previousText === currentText) return [];
      return [{ competitorId: c.id, competitor: c.name, kind, url: `demo/${c.id}/${kind}.txt`, previousDate: null, previousText, currentText }];
    }),
  ),
  question: run.question,
});
// Recapp changed only wording, so it has no page record; it was still watched.
brief.meta.competitors = fixture.competitors.map((c) => c.name);

mkdirSync(new URL("apps/web/data/", root), { recursive: true });
writeFileSync(new URL("apps/web/data/sample-brief.json", root), JSON.stringify(brief, null, 1) + "\n");
console.log(`wrote apps/web/data/sample-brief.json (${brief.signals.length} changes, ${brief.results.length} chain runs)`);
