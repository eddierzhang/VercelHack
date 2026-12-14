// The words that start a run. Kept in one place so every kind of run passes company numbers the same way.
import "server-only";

import type { Simulate } from "@engine/simulate";
import { currentProfile } from "./profile";

/** When numbers were entered in "Your numbers", tell the agent to use them for this run. */
export async function numbersNote(): Promise<string> {
  const { profile, custom } = await currentProfile();
  const about = custom && profile.description ? `\n\nThe business: ${profile.name}. ${profile.description}` : "";
  return custom
    ? `${about}\n\nUse these company numbers for this run. Call set_profile with exactly these values before anything else:\n${JSON.stringify(profile)}`
    : "";
}

export function simulatedRunMessage(simulate: Simulate): string {
  return (
    "Run a staged Runway Radar for a demonstration. Call snapshot_competitors with demo: true and exactly this " +
    `simulate value, then carry on as in the weekly run (run_chains, build_brief, publish_brief):\n${JSON.stringify(simulate)}\n` +
    "Treat the staged change as the week's one signal, skip predictions, and say in your reply that the change was staged, not observed."
  );
}
