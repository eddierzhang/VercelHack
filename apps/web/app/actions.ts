"use server";

import { eveClient } from "@/lib/eve";
import { numbersNote } from "@/lib/run-message";

const MESSAGES = {
  sample: "Run a demo of this week's Runway Radar.",
  live: "Run this week's Runway Radar.",
} as const;

/** Creates a run and returns its session. The caller is already on a page showing that it is starting. */
export async function startRun(kind: keyof typeof MESSAGES): Promise<{ error: string } | { sessionId: string }> {
  try {
    const client = await eveClient();
    // A live run uses the numbers from "Your numbers" when there are any; a sample run never does.
    const numbers = kind === "live" ? await numbersNote() : "";
    const { session } = await client.sessions.create({ message: MESSAGES[kind] + numbers });
    return { sessionId: session.id };
  } catch (error) {
    console.error("startRun failed", error);
    return { error: "The run could not be started: the analyst did not respond. Nothing was changed; try again in a moment." };
  }
}
