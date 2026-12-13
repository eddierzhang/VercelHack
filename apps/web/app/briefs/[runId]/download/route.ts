import { loadBriefHtml, SAMPLE_RUN_ID } from "@/lib/store";

// The self-contained HTML version of a brief, as build_brief.py wrote it.
export async function GET(request: Request, ctx: RouteContext<"/briefs/[runId]/download">) {
  const { runId } = await ctx.params;
  if (runId === SAMPLE_RUN_ID) return Response.redirect(new URL("/brief.html", request.url));
  const html = await loadBriefHtml(runId);
  if (html === null) return new Response("This brief has no saved HTML version.", { status: 404 });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="runway-radar-${runId}.html"`,
      // Generated content: no scripts, and no access to this site's origin.
      "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}
