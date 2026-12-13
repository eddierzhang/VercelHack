import { timingSafeEqual } from "node:crypto";
import { runwayAgent } from "@/lib/agent";

// Agent runs make several model and tool calls, so allow a long request.
export const maxDuration = 300;

// Callers must send "Authorization: Bearer <AGENT_SECRET>". Fails closed if the secret is unset.
function isAuthorized(request: Request) {
  const secret = process.env.AGENT_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const prompt = body?.prompt;
  if (typeof prompt !== "string" || prompt.trim() === "") {
    return Response.json({ error: 'Send JSON like { "prompt": "..." }.' }, { status: 400 });
  }

  try {
    const result = await runwayAgent.generate({ prompt });
    return Response.json({
      text: result.text,
      steps: result.steps.length,
      usage: result.totalUsage,
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Agent run failed. Check the server logs." }, { status: 500 });
  }
}
