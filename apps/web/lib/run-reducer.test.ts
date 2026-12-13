import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { initialRunState, isActive, reduceRun, type RunEvent } from "./run-reducer.ts";

const events = JSON.parse(readFileSync(new URL("./fixtures/run-demo.json", import.meta.url), "utf8")) as RunEvent[];
const upTo = (type: string, nth = 1) => {
  let seen = 0;
  const index = events.findIndex((e) => e.type === type && ++seen === nth);
  return events.slice(0, index + 1);
};

test("nothing has happened before the first event", () => {
  assert.deepEqual(reduceRun([]), initialRunState());
});

test("a recorded sample run ends with every step done", () => {
  const state = reduceRun(events);
  for (const step of Object.values(state.steps)) assert.equal(step.status, "done");
  assert.equal(state.finished, true);
  assert.equal(state.sample, true);
  assert.equal(state.error, null);
  assert.match(state.runId ?? "", /^\d{8}-\d{6}$/);
  assert.deepEqual(state.competitors.map((c) => [c.name, c.status]), [["Scribely (demo)", "done"]]);
  assert.ok(state.kept.length >= 1);
  assert.equal(state.results.length >= state.kept.length, true);
  assert.equal(state.baselineRunway, 13.5);
  assert.ok(state.brief);
  assert.equal(state.published?.stored, false);
  assert.equal(isActive(state), false);
});

test("the timeline moves one step at a time", () => {
  const snapshotting = reduceRun(upTo("call.started"));
  assert.equal(snapshotting.steps.snapshot.status, "running");
  assert.equal(snapshotting.steps.decide.status, "waiting");

  const deciding = reduceRun(upTo("call.settled"));
  assert.equal(deciding.steps.snapshot.status, "done");
  assert.equal(deciding.steps.decide.status, "running");
  assert.equal(isActive(deciding), true);
});

test("publishing needs no approval: the step runs and finishes on its own", () => {
  const publish: RunEvent[] = [
    { type: "turn.started", data: {} },
    { type: "call.requested", data: { callId: "a", capability: { name: "snapshot_competitors" }, input: {} } },
    { type: "call.settled", data: { callId: "a", outcome: "completed", output: { runId: "20261214-070000", notChecked: [] } } },
    { type: "call.requested", data: { callId: "p", capability: { name: "publish_brief" }, input: { runId: "20261214-070000" } } },
  ];
  const publishing = reduceRun(publish);
  assert.equal(publishing.steps.publish.status, "running");
  assert.equal(publishing.published, null);
  assert.equal(isActive(publishing), true);

  const state = reduceRun(
    publish.concat([
      { type: "data.emitted", data: { kind: "brief-published", value: { runId: "20261214-070000", url: null, stored: false } } },
      { type: "call.settled", data: { callId: "p", outcome: "completed", output: { runId: "20261214-070000", url: null } } },
      { type: "turn.settled", data: { outcome: "completed" } },
    ]),
  );
  assert.equal(state.steps.publish.status, "done");
  assert.deepEqual(state.published, { url: null, stored: false });
  assert.equal(state.error, null);
});

test("a failed step is reported in plain words with the raw error kept", () => {
  const failing = upTo("call.requested").concat([
    { type: "call.settled", data: { callId: events.find((e) => e.type === "call.requested")!.data!.callId, outcome: "failed", error: { message: "sandbox quota exceeded" } } },
    { type: "turn.settled", data: { outcome: "completed" } },
  ]);
  const state = reduceRun(failing);
  assert.equal(state.steps.snapshot.status, "failed");
  assert.equal(state.steps.snapshot.error, "sandbox quota exceeded");
  assert.match(state.error ?? "", /Checking your competitors' pages/);
});

test("a week with no material changes stops after the chains step", () => {
  const quiet: RunEvent[] = [
    { type: "turn.started", data: {} },
    { type: "call.requested", data: { callId: "a", capability: { name: "snapshot_competitors" }, input: {} } },
    { type: "call.settled", data: { callId: "a", outcome: "completed", output: { runId: "20261214-070000", notChecked: [] } } },
    { type: "call.requested", data: { callId: "b", capability: { name: "run_chains" }, input: { signals: [], dismissed: [{ competitor: "Otter.ai", page: "pricing", reason: "Footer reworded." }] } } },
    { type: "call.settled", data: { callId: "b", outcome: "completed", output: { baselineRunway: 13.5, results: [] } } },
    { type: "turn.settled", data: { outcome: "completed" } },
  ];
  const state = reduceRun(quiet);
  assert.equal(state.noChanges, true);
  assert.equal(state.baselineRunway, 13.5);
  assert.equal(state.dismissed.length, 1);
  assert.equal(state.steps.brief.status, "waiting");
  assert.equal(state.finished, true);
});
