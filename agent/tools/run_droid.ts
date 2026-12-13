import { defineTool } from "eve/tools";
import { z } from "zod";

import { DROIDS, github, runDroid } from "../lib/droid";

export default defineTool({
  description:
    "Run a Factory Droid for a claimed Board task: add-competitor adds an entry to competitors.json, add-chain adds " +
    "or edits a rule in chains.json. The Droid works on a fresh clone in its own Vercel Sandbox, the repo checks " +
    "(typecheck and check:chains) run on its change, and a pull request is opened. Returns the PR link, the files " +
    "changed and the check output. Takes a few minutes.",
  inputSchema: z.object({
    droid: z.enum(DROIDS),
    title: z.string().min(5).max(120).describe("Short PR title, e.g. 'Add competitor tl;dv'."),
    task: z.string().min(10).describe("The task's full text: what to add, with every URL and number the person gave."),
    taskRef: z.string().describe("The Board task's ID or link, so the PR points back to it."),
  }),
  async execute({ droid, title, task, taskRef }) {
    const slug = taskRef.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(-40).toLowerCase() || "task";
    const branch = `droid/${droid}-${slug}-${Date.now().toString(36)}`;
    const run = await runDroid({ droid, title, task, branch });
    if (run.status !== "pushed") {
      return { opened: false, status: run.status, seconds: run.seconds, droidLog: run.droidLog };
    }
    const base = process.env.GITHUB_BASE_BRANCH ?? "main";
    const pr = await github("/pulls", {
      method: "POST",
      body: {
        title,
        head: run.branch,
        base,
        draft: !run.checksPassed,
        body:
          `Opened by a Factory Droid (\`${droid}\`) for Board task ${taskRef}.\n\n` +
          `**Task**\n\n${task}\n\n**Files changed**\n\n${run.changedFiles.map((f) => `- \`${f}\``).join("\n")}\n\n` +
          `**Checks** (${run.checksPassed ? "passed" : "FAILED, opened as draft"})\n\n\`\`\`\n${run.checks}\n\`\`\`\n\n` +
          "Review before merging. Merging deploys a new agent version.",
      },
    });
    return {
      opened: true,
      prUrl: pr.html_url,
      prNumber: pr.number,
      checksPassed: run.checksPassed,
      changedFiles: run.changedFiles,
      checks: run.checks,
      seconds: run.seconds,
    };
  },
});
