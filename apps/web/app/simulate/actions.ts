"use server";

import { redirect } from "next/navigation";
import { simulateSchema } from "@engine/simulate";
import { eveClient } from "@/lib/eve";
import { numbersNote, simulatedRunMessage } from "@/lib/run-message";
import { loadAddedCompetitors } from "@/lib/store";
import { competitors } from "@/lib/workspace";

export type StageState = { error: string } | null;

/** Starts a run on a staged competitor change and goes to its page. */
export async function stageChange(_: StageState, formData: FormData): Promise<StageState> {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const number = (name: string) => Number(text(name).replace(/[$,%\s]/g, ""));
  const mode = text("mode") === "real-page" ? "real-page" : "invented";
  const type = mode === "real-page" ? "price" : text("type");
  // Only the field for the chosen kind of change is on the form; the others keep their defaults.
  const parsed = simulateSchema.safeParse({
    competitorId: text("competitorId"),
    mode,
    type,
    happened: text("happened") === "yes",
    cut: type === "price" ? number("cut") / 100 : undefined,
    feature: type === "launch" ? text("feature") : undefined,
    amountMillions: type === "funding" ? number("amountMillions") : undefined,
    description: type === "described" ? text("description") : undefined,
  });
  if (parsed.success && type === "described" && !parsed.data.description) return { error: "Describe the change in a sentence, at least 10 characters." };
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const reason: Record<string, string> = {
      cut: "The price cut must be between 1 and 90 percent.",
      feature: "Describe the launched feature in 3 to 120 characters.",
      amountMillions: "The round size must be between 1 and 10,000 million dollars.",
      description: "Describe the change in a sentence, between 10 and 300 characters.",
    };
    return { error: reason[field] ?? "Choose a competitor and a kind of change." };
  }
  const competitor = [...competitors, ...(await loadAddedCompetitors())].find((c) => c.id === parsed.data.competitorId);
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
