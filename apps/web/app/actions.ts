"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { GATE_COOKIE, gateToken } from "@engine/gate";
import { gateConfigured, requireUser } from "@/lib/auth";
import { eveClient } from "@/lib/eve";
import { saveApprovalNote } from "@/lib/store";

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
    const { session } = await client.sessions.create({ message: MESSAGES[kind] });
    sessionId = session.id;
  } catch (error) {
    console.error("startRun failed", error);
    return { error: "The run could not be started: the analyst did not respond. Nothing was changed; try again in a moment." };
  }
  redirect(`/runs/${encodeURIComponent(sessionId)}`);
}

const url = z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "must start with http:// or https://");
const money = z.number().finite();

const customRunSchema = z.object({
  startup: z.object({
    url,
    name: z.string().trim().max(80).optional(),
    mrr: money.positive(),
    netBurn: money,
    cash: money.positive(),
    monthlyGrowth: z.number().min(-0.5).max(2).optional(),
    monthlyChurn: z.number().min(0).max(1).optional(),
    grossMargin: z.number().min(-1).max(1).optional(),
    pricePerSeat: money.nonnegative().optional(),
  }),
  competitors: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        pricingUrl: url,
        changelogUrl: url.optional(),
      }),
    )
    .min(1)
    .max(5),
});
export type CustomRunInput = z.input<typeof customRunSchema>;

/**
 * A one-off run for the visitor's own startup against the competitors they named. The agent
 * reads the startup's site but does not search for competitors, and nothing is saved to the
 * weekly history.
 */
export async function startCustomRun(input: CustomRunInput): Promise<{ error: string }> {
  await requireUser();
  const parsed = customRunSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: `Check ${issue?.path.join(" → ") || "the form"}: ${issue?.message ?? "invalid value"}.` };
  }
  const { startup, competitors } = parsed.data;
  const message =
    "Run Runway Radar once for my startup against the competitors I list. Use exactly these competitors and do " +
    "not search for others. Read my startup's site for what it sells and its price.\n\n" +
    "```json\n" +
    JSON.stringify({ startup, competitors }, null, 2) +
    "\n```\n\n" +
    "Monthly figures are in USD; rates are fractions (0.05 = 5% a month). Growth is new MRR growth before churn.";
  let sessionId: string;
  try {
    const client = await eveClient();
    const { session } = await client.sessions.create({ message });
    sessionId = session.id;
  } catch (error) {
    console.error("startCustomRun failed", error);
    return { error: "The run could not be started: the analyst did not respond. Nothing was changed; try again in a moment." };
  }
  redirect(`/runs/${encodeURIComponent(sessionId)}`);
}

export async function startRunFromForm(formData: FormData): Promise<void> {
  const kind = formData.get("kind") === "sample" ? "sample" : "live";
  const result = await startRun(kind);
  redirect(`/?problem=${encodeURIComponent(result.error)}`);
}

/**
 * Answers a brief's approval request. The new state is not returned: the Run page takes it
 * from the next event the agent sends, the same path a Board reply follows.
 */
export async function answerApproval(input: {
  sessionId: string;
  interactionId: string;
  decision: "approve" | "deny";
  runId: string | null;
  note: string;
}): Promise<{ ok: boolean; message?: string }> {
  await requireUser();
  try {
    const note = input.note.trim().slice(0, 500);
    if (note && input.runId) await saveApprovalNote(input.runId, note);
    const client = await eveClient();
    await client.sessions.attach(input.sessionId).respond([{ interactionId: input.interactionId, optionId: input.decision }]);
    return { ok: true };
  } catch (error) {
    console.error("answerApproval failed", error);
    return { ok: false, message: "Your answer did not reach the analyst. The brief is unchanged; try again." };
  }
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
