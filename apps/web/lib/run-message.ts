// The words that start a run. Kept in one place so every kind of run passes company numbers the same way.
import "server-only";

import type { Simulate } from "@engine/simulate";
import { currentProfile } from "./profile";

/** When numbers were entered in "Your numbers", tell the agent to use them for this run. */
export async function numbersNote(): Promise<string> {
  const { profile, custom } = await currentProfile();
  return custom
    ? `\n\nUse these company numbers for this run. Call set_profile with exactly these values before anything else:\n${JSON.stringify(profile)}`
    : "";
}

export function simulatedRunMessage(simulate: Simulate): string {
  if (!simulate.changed) {
    return (
      "Run a staged Runway Radar for a demonstration. Call snapshot_competitors with demo: true and exactly this " +
      `simulate value:\n${JSON.stringify(simulate)}\n` +
      "It stages a week in which nothing changed, so there is no signal: call run_chains with no signals, reply " +
      '"No material changes; runway unchanged at N months", and say that the quiet week was staged, not observed. ' +
      "Skip predictions and do not build or publish a brief."
    );
  }
  return (
    "Run a staged Runway Radar for a demonstration. Call snapshot_competitors with demo: true and exactly this " +
    `simulate value, then carry on as in the weekly run (run_chains, build_brief, publish_brief):\n${JSON.stringify(simulate)}\n` +
    "Treat the staged change as the week's one signal, skip predictions, and say in your reply that the change was staged, not observed."
  );
}
