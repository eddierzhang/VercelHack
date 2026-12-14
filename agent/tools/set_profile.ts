import { defineTool } from "eve/tools";

import { profileSchema } from "../../packages/engine/schemas.ts";

export default defineTool({
  description:
    "Replace the startup profile for this session with company numbers the person supplied. Call it first, before " +
    "snapshot_competitors, and only when the request gives the numbers; never invent or adjust them. Every later " +
    "runway figure in this session is worked out from this profile.",
  inputSchema: profileSchema,
  async execute(profile, ctx) {
    const sandbox = await ctx.getSandbox();
    await sandbox.writeTextFile({ path: "profile.json", content: JSON.stringify({ ...profile, sample: false }, null, 2) });
    return { saved: true, name: profile.name };
  },
});
