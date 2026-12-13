import { defineTool } from "eve/tools";
import { z } from "zod";

import { runJobs } from "../lib/fanout";
import { readRequired, runDir } from "../lib/workspace";

export default defineTool({
  description:
    "Build the HTML stress-test report for a run, with your written summary at the top. " +
    "Call after run_stress_test. The summary is short markdown: paragraphs or '- ' bullets, **bold** allowed.",
  inputSchema: z.object({
    runId: z.string().describe("The run id returned by run_stress_test."),
    summary: z.string().min(40).max(4000).describe("Plain-language summary of the results for the report."),
  }),
  async execute({ runId, summary }, ctx) {
    const sandbox = await ctx.getSandbox();
    const dir = runDir(runId);
    const [results, builder] = await Promise.all([
      readRequired(sandbox, `${dir}/results.json`),
      readRequired(sandbox, "build_report.py"),
    ]);
    const [built] = await runJobs([
      {
        name: `report-${runId}`,
        files: [
          { path: "build_report.py", content: builder },
          { path: "results.json", content: results },
          { path: "summary.md", content: summary },
        ],
        command: "python3 build_report.py results.json report.html --summary summary.md",
        outputFile: "report.html",
      },
    ]);
    await sandbox.writeTextFile({ path: `${dir}/report.html`, content: built.output });
    return { runId, reportPath: `${dir}/report.html`, bytes: built.output.length };
  },
});
