import { get } from "@vercel/blob";

// Serves a published brief from the private Blob store, by run id.
export async function GET(_request: Request, ctx: RouteContext<"/briefs/[runId]">) {
  const { runId } = await ctx.params;
  if (!/^[0-9]{8}-[0-9]{6}$/.test(runId)) return new Response("Not found", { status: 404 });

  const found = await get(`briefs/${runId}.html`, { access: "private", useCache: false }).catch(() => null);
  if (!found) return new Response("Brief not found", { status: 404 });

  const html = await new Response(found.stream).text();
  // Relative links in a brief (the demo's source file) resolve from the site root.
  const page = html.replace(/<head>/i, '<head><base href="/" target="_blank">');
  return new Response(page, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The brief is generated content: no scripts, and no access to this site's origin.
      "content-security-policy":
        "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "cache-control": "private, max-age=60",
    },
  });
}
