import { isSignedIn } from "@/lib/auth";
import { eveClient } from "@/lib/eve";
import { clampWhatIf } from "@/lib/what-if";
import { chains } from "@/lib/workspace";

export const maxDuration = 120;

type Picked = { trigger: string; reading: string; params: { name: string; value: number }[]; overrides: { name: string; value: number }[] };

const outputSchema = {
  type: "object",
  properties: {
    trigger: { type: "string", enum: chains.map((c) => c.trigger) },
    reading: { type: "string", description: "One sentence, second person, on how you read the question. No runway figures." },
    params: { type: "array", items: { type: "object", properties: { name: { type: "string" }, value: { type: "number" } }, required: ["name", "value"], additionalProperties: false } },
    overrides: { type: "array", items: { type: "object", properties: { name: { type: "string" }, value: { type: "number" } }, required: ["name", "value"], additionalProperties: false } },
  },
  required: ["trigger", "reading", "params", "overrides"],
  additionalProperties: false,
} as const;

// Reads a what-if question into a chain and the values to run it with. No figure is computed
// here or by the model: the browser runs the engine on what this returns.
export async function POST(request: Request) {
  if (!(await isSignedIn())) return Response.json({ error: "Sign in to ask a what-if." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 300) : "";
  if (question === "") return Response.json({ error: "Type a question first." }, { status: 400 });

  const menu = chains
    .map(
      (c) =>
        `- ${c.trigger} (${c.name}). Params: ${c.params.map((p) => `${p.name} (${p.why ?? "fraction"})`).join(", ") || "none"}. ` +
        `Assumptions: ${c.assumptions.map((a) => `${a.name} default ${a.default}, range ${a.min} to ${a.max}`).join("; ")}.`,
    )
    .join("\n");
  const message =
    "Map this what-if question to exactly one of our chains. Do not call any tools and do not work out any runway, " +
    "breakeven or cash figure: only choose the chain and its inputs. Give every param the chain needs, as a fraction " +
    "(a 50% cut is 0.5). Under overrides, list only assumptions the question explicitly changes, within their range; " +
    "otherwise leave it empty.\n\nChains:\n" +
    menu +
    `\n\nQuestion: ${question}`;

  try {
    const client = await eveClient();
    const { session, delivery } = await client.sessions.create<Picked>({ message, outputSchema });
    const result = await delivery.result();
    void session.end({ reason: "what-if answered" }).catch(() => undefined);
    const picked = result.data;
    const chain = chains.find((c) => c.trigger === picked?.trigger);
    if (!picked || !chain) return Response.json({ error: "That question could not be matched to one of your chains. Try one of the examples." }, { status: 422 });
    const toRecord = (list: { name: string; value: number }[]) => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]));
    return Response.json({
      question,
      reading: String(picked.reading ?? "").slice(0, 300),
      trigger: chain.trigger,
      ...clampWhatIf(chain, { params: toRecord(picked.params), overrides: toRecord(picked.overrides) }),
    });
  } catch (error) {
    console.error("what-if failed", error);
    return Response.json({ error: "The what-if could not be read just now. Nothing was changed; try again." }, { status: 502 });
  }
}
