"use server";

import { eveClient } from "@/lib/eve";
import { numbersNote } from "@/lib/run-message";

const MESSAGES = {
  sample: "Run a demo of this week's Runway Radar.",
  live: "Run this week's Runway Radar.",
  // The business description and numbers follow in the note that numbersNote adds.
  first: "Run a first Runway Radar for a new business: choose its real competitors from the description below and report their recent moves.",
} as const;

/** Creates a run and returns its session. The caller is already on a page showing that it is starting. */
export async function startRun(kind: keyof typeof MESSAGES): Promise<{ error: string } | { sessionId: string }> {
  try {
    const client = await eveClient();
    // Every run uses the visitor's own business details when they have entered any.
    const numbers = await numbersNote();
    const { session } = await client.sessions.create({ message: MESSAGES[kind] + numbers });
    return { sessionId: session.id };
  } catch (error) {
    console.error("startRun failed", error);
    return { error: "The run could not be started: the analyst did not respond. Nothing was changed; try again in a moment." };
  }
}
