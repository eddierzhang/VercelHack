import { ToolLoopAgent, isStepCount, tool } from "ai";
import { z } from "zod";

// A plain "provider/model" string routes through Vercel AI Gateway.
// Auth comes from AI_GATEWAY_API_KEY, or from the OIDC token on Vercel deployments.
const MODEL = "anthropic/claude-opus-5.5";

// Example tool. Copy this shape to add your own: a description the model reads,
// a zod schema for the input, and an execute function that returns JSON.
const getCurrentTime = tool({
  description: "Get the current date and time in a given IANA time zone.",
  inputSchema: z.object({
    timeZone: z.string().describe('IANA time zone, e.g. "America/Los_Angeles"'),
  }),
  execute: async ({ timeZone }) => {
    try {
      return {
        timeZone,
        now: new Date().toLocaleString("en-US", { timeZone, dateStyle: "full", timeStyle: "long" }),
      };
    } catch {
      return { error: `Unknown time zone: ${timeZone}` };
    }
  },
});

export const agent = new ToolLoopAgent({
  model: MODEL,
  instructions:
    "You are a helpful assistant. Use your tools when they help answer the question. " +
    "Your answer is shown as plain text, so write in plain sentences and paragraphs with no Markdown: " +
    "no asterisks, pound signs, backticks, or bullet symbols.",
  tools: { getCurrentTime },
  stopWhen: isStepCount(10),
});
