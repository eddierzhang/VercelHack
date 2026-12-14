"use server";

import { redirect } from "next/navigation";
import { simulateSchema } from "@engine/simulate";
import { eveClient } from "@/lib/eve";
import { numbersNote, simulatedRunMessage } from "@/lib/run-message";
import { competitors } from "@/lib/workspace";

export type StageState = { error: string } | null;

/** Starts a run on a staged competitor change and goes to its page. */
export async function stageChange(_: StageState, formData: FormData): Promise<StageState> {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const number = (name: string) => Number(text(name).replace(/[$,%\s]/g, ""));
  const changed = text("changed") !== "no";
  const mode = changed && text("mode") === "real-page" ? "real-page" : "invented";
  // A staged week with no change has no kind; "price" only satisfies the schema.
  const type = !changed || mode === "real-page" ? "price" : text("type");
  // Only the field for the chosen kind of change is on the form; the others keep their defaults.
  const parsed = simulateSchema.safeParse({
    competitorId: text("competitorId"),
    mode,
    type,
    changed,
    cut: changed && type === "price" ? number("cut") / 100 : undefined,
    feature: type === "launch" ? text("feature") : undefined,
    amountMillions: type === "funding" ? number("amountMillions") : undefined,
  });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const reason: Record<string, string> = {
      cut: "The price cut must be between 1 and 90 percent.",
      feature: "Describe the launched feature in 3 to 120 characters.",
      amountMillions: "The round size must be between 1 and 10,000 million dollars.",
    };
    return { error: reason[field] ?? "Choose a competitor and a kind of change." };
  }
  const competitor = competitors.find((c) => c.id === parsed.data.competitorId);
  if (!competitor) return { error: "Choose a competitor from your watchlist." };
  if (mode === "real-page" && !competitor.pricingUrl) return { error: `${competitor.name} has no pricing page on the watchlist; invent the change instead.` };

  let sessionId: string;
  try {
    const client = await eveClient();
    const { session } = await client.sessions.create({ message: simulatedRunMessage(parsed.data) + (await numbersNote()) });
    sessionId = session.id;
  } catch (error) {
    console.error("stageChange failed", error);
    return { error: "The run could not be started: the analyst did not respond. Try again in a moment." };
  }
  redirect(`/runs/${encodeURIComponent(sessionId)}`);
}
