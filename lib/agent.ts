import { ToolLoopAgent, isStepCount, tool } from "ai";
import { z } from "zod";

// A plain "provider/model" string routes through Vercel AI Gateway.
// Auth comes from AI_GATEWAY_API_KEY, or from the OIDC token on Vercel deployments.
const MODEL = "anthropic/claude-opus-5.5";

const MAX_PAGE_CHARS = 20_000;

const fetchPage = tool({
  description:
    "Fetch a public web page (for example a competitor's pricing page or changelog) and return its visible text.",
  inputSchema: z.object({
    url: z.string().url().describe("Public https URL to fetch"),
  }),
  execute: async ({ url }) => {
    if (new URL(url).protocol !== "https:") {
      return { error: "Only https URLs are allowed." };
    }
    const res = await fetch(url, {
      headers: { "user-agent": "runway-radar/0.1" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { error: `Fetch failed with status ${res.status}.` };

    const html = await res.text();
    const text = html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      url,
      text: text.slice(0, MAX_PAGE_CHARS),
      truncated: text.length > MAX_PAGE_CHARS,
    };
  },
});

const projectRunway = tool({
  description:
    "Project runway in months from a startup's monthly numbers. Each month MRR grows by (growth - churn), and cash falls by opex minus gross profit. Call it twice (baseline and scenario) to measure the impact of a change.",
  inputSchema: z.object({
    cash: z.number().describe("Cash in the bank, in dollars"),
    mrr: z.number().describe("Monthly recurring revenue, in dollars"),
    monthlyGrowth: z.number().describe("Monthly MRR growth as a fraction, e.g. 0.08"),
    monthlyChurn: z.number().describe("Monthly churn as a fraction, e.g. 0.02"),
    grossMargin: z.number().describe("Gross margin as a fraction, e.g. 0.62"),
    opex: z.number().describe("Monthly operating costs excluding cost of revenue, in dollars"),
  }),
  execute: async ({ cash, mrr, monthlyGrowth, monthlyChurn, grossMargin, opex }) => {
    const CAP = 36;
    for (let month = 1; month <= CAP; month++) {
      cash -= opex - mrr * grossMargin;
      mrr *= 1 + monthlyGrowth - monthlyChurn;
      if (cash < 0) return { runwayMonths: month, capped: false };
    }
    return { runwayMonths: CAP, capped: true };
  },
});

export const runwayAgent = new ToolLoopAgent({
  model: MODEL,
  instructions: `You are Runway Radar, an analyst for AI startups.
Given a startup's numbers and competitor pages, find what competitors changed and explain what each change does to the startup's runway.
Use fetchPage to read public competitor pages. Use projectRunway for every runway number; never estimate runway in your head.
Show the cause-and-effect chain step by step, state every assumption you made, and say plainly when a page shows no meaningful change.`,
  tools: { fetchPage, projectRunway },
  stopWhen: isStepCount(15),
});
