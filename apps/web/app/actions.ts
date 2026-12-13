"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { GATE_COOKIE, gateToken } from "@engine/gate";
import { gateConfigured, requireUser } from "@/lib/auth";
import { eveClient } from "@/lib/eve";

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
    name: z.string().trim().min(1).max(80),
    url,
    // Optional: without MRR, burn and cash the runway uses the sample numbers, labeled as sample.
    mrr: money.positive().optional(),
    netBurn: money.optional(),
    cash: money.positive().optional(),
    monthlyGrowth: z.number().min(-0.5).max(2).optional(),
    monthlyChurn: z.number().min(0).max(1).optional(),
    grossMargin: z.number().min(-1).max(1).optional(),
    pricePerSeat: money.nonnegative().optional(),
  }),
  competitors: z
    .array(z.object({ name: z.string().trim().min(1).max(80), url }))
    .min(1)
    .max(5),
});
export type CustomRunInput = z.input<typeof customRunSchema>;

/**
 * A one-off run for the visitor's own startup against the competitors they named, from names
 * and links alone. The agent reads every site, finds each competitor's pricing page itself and
 * runs the rest of the radar. Nothing is saved to the weekly history.
 */
export async function startCustomRun(input: CustomRunInput): Promise<{ error: string }> {
  await requireUser();
  const parsed = customRunSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: `Check ${issue?.path.join(" → ") || "the form"}: ${issue?.message ?? "invalid value"}.` };
  }
  const { startup, competitors } = parsed.data;
  const core = [startup.mrr, startup.netBurn, startup.cash].filter((v) => v !== undefined).length;
  if (core !== 0 && core !== 3) return { error: "Give all three of MRR, monthly burn and cash, or leave all three empty." };
  const message =
    "[Startup form] Run Runway Radar once for my startup against the competitors I list. Use exactly these " +
    "competitors and do not search for others. Read my startup's site for what it sells and its price, and find " +
    "each competitor's pricing page from its link.\n\n" +
    "```json\n" +
    JSON.stringify({ startup, competitors }, null, 2) +
    "\n```\n\n" +
    (core === 3
      ? "Monthly figures are in USD; rates are fractions (0.05 = 5% a month). Growth is new MRR growth before churn."
      : "I did not give my numbers: don't ask for them. Run on the sample numbers and say the runway figures are sample data.");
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
