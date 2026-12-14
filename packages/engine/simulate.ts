// Staged competitor changes for demonstrations: a change is produced on demand instead of
// waiting for a real site to move. Every staged run is labelled as sample data.
import { z } from "zod";

export const simulateSchema = z.object({
  competitorId: z.string(),
  /** "real-page": today's real pricing page against an invented last-week copy with higher prices. "invented": both copies are made up. */
  mode: z.enum(["real-page", "invented"]),
  /** "described" is a change written in plain words, which the analyst reads like any other news item. */
  type: z.enum(["price", "launch", "funding", "described"]),
  /** true: the change really happened and is being entered by hand, so the run is recorded in History like a live one. false: sample data. */
  happened: z.boolean().default(false),
  cut: z.number().min(0.01).max(0.9).default(0.3).describe("Price cut as a fraction, for type price."),
  feature: z.string().min(3).max(120).default("Automatic action-item sync to Asana and Linear").describe("What was launched, for type launch."),
  amountMillions: z.number().min(1).max(10000).default(50).describe("Round size in millions of dollars, for type funding."),
  description: z.string().min(10).max(300).optional().describe("The change in plain words, for type described."),
});
export type Simulate = z.infer<typeof simulateSchema>;

export type StagedPage = { kind: "pricing" | "changelog" | "news"; url: string; previousText: string; currentText: string };

const money = (n: number, decimals: boolean) => (decimals ? n.toFixed(2) : String(Math.round(n)));

/** Today's page with every non-zero dollar price raised, as last week's copy would read before a cut. */
export function raisePrices(text: string, cut: number): { text: string; changed: number } {
  let changed = 0;
  const raised = text.replace(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/g, (match, whole: string, cents?: string) => {
    const value = Number(whole.replace(/,/g, "") + (cents ?? ""));
    if (!(value > 0)) return match;
    changed++;
    return `$${money(value / (1 - cut), Boolean(cents))}`;
  });
  return { text: raised, changed };
}

/** Both copies of a page, made up: only the staged change differs between them. */
export function inventPage(
  competitor: { name: string; pricingUrl?: string | null; changelogUrl?: string | null; lastPrices?: { plan: string; pricePerSeat: number }[] },
  sim: Simulate,
  today: string,
): StagedPage {
  const note = sim.happened
    ? `(ENTERED BY HAND: this change to ${competitor.name} was reported by the team, not fetched from the page)`
    : `(SIMULATED FOR A DEMONSTRATION: this change to ${competitor.name} was staged, not observed)`;
  if (sim.type === "price") {
    const plan = competitor.lastPrices?.[0]?.plan ?? "Pro";
    const before = competitor.lastPrices?.[0]?.pricePerSeat ?? 20;
    const after = Math.max(1, Math.round(before * (1 - sim.cut)));
    const page = (price: number) =>
      `${competitor.name} pricing ${note}\nFree: $0 per seat per month.\n${plan}: $${price} per seat per month, billed annually.\nBusiness: $${Math.round(before * 1.75)} per seat per month.\n`;
    return { kind: "pricing", url: competitor.pricingUrl ?? "simulated", previousText: page(before), currentText: page(after) };
  }
  if (sim.type === "described") {
    const head = `News about ${competitor.name} ${note}\n`;
    return {
      kind: "news",
      url: competitor.pricingUrl ?? "simulated",
      previousText: `${head}Nothing new this week.\n`,
      currentText: `${head}${today}: ${competitor.name}: ${(sim.description ?? "").replace(/\s+/g, " ").trim()}\n`,
    };
  }
  if (sim.type === "launch") {
    const head = `${competitor.name} changelog ${note}\n`;
    return {
      kind: "changelog",
      url: competitor.changelogUrl ?? competitor.pricingUrl ?? "simulated",
      previousText: `${head}No new entries this week.\n`,
      currentText: `${head}${today}: Launched: ${sim.feature}. Generally available on all paid plans.\n`,
    };
  }
  const head = `News about ${competitor.name} ${note}\n`;
  return {
    kind: "news",
    url: competitor.pricingUrl ?? "simulated",
    previousText: `${head}No funding news this week.\n`,
    currentText: `${head}${today}: ${competitor.name} raises a $${sim.amountMillions}M funding round to expand sales and marketing.\n`,
  };
}
