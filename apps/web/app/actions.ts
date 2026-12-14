"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, gateToken } from "@engine/gate";
import { gateConfigured, requireUser } from "@/lib/auth";
import { eveClient } from "@/lib/eve";
import { numbersNote } from "@/lib/run-message";

const MESSAGES = {
  sample: "Run a demo of this week's Runway Radar.",
  live: "Run this week's Runway Radar.",
} as const;

/** Creates a run and goes straight to its page. */
export async function startRun(kind: keyof typeof MESSAGES): Promise<{ error: string }> {
  await requireUser();
  let sessionId: string;
  try {
    const client = await eveClient();
    // A live run uses the numbers from "Your numbers" when there are any; a sample run never does.
    const numbers = kind === "live" ? await numbersNote() : "";
    const { session } = await client.sessions.create({ message: MESSAGES[kind] + numbers });
    sessionId = session.id;
  } catch (error) {
    console.error("startRun failed", error);
    return { error: "The run could not be started: the analyst did not respond. Nothing was changed; try again in a moment." };
  }
  redirect(`/runs/${encodeURIComponent(sessionId)}`);
}

export async function startRunFromForm(formData: FormData): Promise<void> {
  const kind = formData.get("kind") === "sample" ? "sample" : "live";
  const result = await startRun(kind);
  redirect(`/?problem=${encodeURIComponent(result.error)}`);
}

export async function signIn(_: { error: string } | null, formData: FormData): Promise<{ error: string }> {
  const given = String(formData.get("passcode") ?? "");
  if (!gateConfigured()) return { error: "No passcode has been set for this site yet. Ask whoever deployed it to set RADAR_PASSCODE." };
  if (gateToken(given) !== gateToken(process.env.RADAR_PASSCODE!)) return { error: "That passcode is not right." };
  (await cookies()).set(GATE_COOKIE, gateToken(given), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(GATE_COOKIE);
  redirect("/sign-in");
}
