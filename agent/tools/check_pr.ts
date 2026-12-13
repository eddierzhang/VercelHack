import { defineTool } from "eve/tools";
import { z } from "zod";

import { github } from "../lib/droid";

export default defineTool({
  description: "Check a Droid pull request's state: open, merged or closed, with its review decision count.",
  inputSchema: z.object({ prNumber: z.number().int().positive() }),
  async execute({ prNumber }) {
    const pr = await github(`/pulls/${prNumber}`);
    const reviews = (await github(`/pulls/${prNumber}/reviews`).catch(() => [])) as unknown as { state: string }[];
    return {
      prNumber,
      url: pr.html_url,
      state: pr.merged ? "merged" : pr.state,
      mergedAt: pr.merged_at ?? null,
      approvals: Array.isArray(reviews) ? reviews.filter((r) => r.state === "APPROVED").length : 0,
    };
  },
});
