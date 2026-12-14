"use client";

import { useActionState, useState } from "react";
import { stageChange } from "./actions";

type Kind = "described" | "price" | "launch" | "funding";

export function StageForm({ competitors }: { competitors: { id: string; name: string; hasPricingPage: boolean }[] }) {
  const [state, action, pending] = useActionState(stageChange, null);
  const [happened, setHappened] = useState(false);
  const [mode, setMode] = useState<"invented" | "real-page">("invented");
  const [type, setType] = useState<Kind>("described");
  const [description, setDescription] = useState("");
  // Controlled, so a rejected submit does not reset what was chosen or typed.
  const [competitorId, setCompetitorId] = useState(competitors[0]?.id ?? "");
  const [cut, setCut] = useState("30");
  const [feature, setFeature] = useState("Automatic action-item sync to Asana and Linear");
  const [amount, setAmount] = useState("50");
  const kind: Kind = mode === "real-page" ? "price" : type;
  const input = "rounded-lg border border-border bg-transparent px-3 py-2 font-normal";

  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Competitor
        <select name="competitorId" required value={competitorId} onChange={(event) => setCompetitorId(event.target.value)} className={input}>
          {competitors.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Did this change actually happen?</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="happened" value="no" checked={!happened} onChange={() => setHappened(false)} className="mt-1" />
          <span>
            <span className="font-medium">No, it is made up.</span>{" "}
            <span className="text-muted">
              The run and its brief are labelled as sample data, the competitor is shown as “(simulated)”, and nothing is added to History.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="happened" value="yes" checked={happened} onChange={() => setHappened(true)} className="mt-1" />
          <span>
            <span className="font-medium">Yes, it really happened.</span>{" "}
            <span className="text-muted">
              The run is added to History and to this week&apos;s signals as a real change, under the competitor&apos;s own name. The page text says it was entered by hand.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Where the change comes from</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="mode" value="invented" checked={mode === "invented"} onChange={() => setMode("invented")} className="mt-1" />
          <span>
            <span className="font-medium">Invent it.</span>{" "}
            <span className="text-muted">Both the before and after pages are written from what you enter here. Fast, and works offline for any kind of change.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="mode" value="real-page" checked={mode === "real-page"} onChange={() => setMode("real-page")} className="mt-1" />
          <span>
            <span className="font-medium">Use their real pricing page.</span>{" "}
            <span className="text-muted">
              Today&apos;s page is fetched live and compared with an invented copy of last week&apos;s, with every price higher. Price cuts only.
            </span>
          </span>
        </label>
      </fieldset>

      {mode === "invented" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          What changed
          <select name="type" value={type} onChange={(event) => setType(event.target.value as Kind)} className={input}>
            <option value="described">Describe it in your own words</option>
            <option value="price">A price cut</option>
            <option value="launch">A feature launch</option>
            <option value="funding">A funding round</option>
          </select>
        </label>
      )}

      {kind === "described" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          What happened
          <textarea
            name="description"
            required
            minLength={10}
            maxLength={300}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="For example: they made their Pro plan free for teams under 10, or they were acquired by Salesforce, or they had a week-long outage."
            className={input}
          />
          <span className="text-xs font-normal text-muted">
            Plain words are fine, and it can be anything: a price change, a launch, a funding round, a partnership, an acquisition, an outage, a lawsuit. The analyst reads it like a news item and decides what it does to your growth, churn, margin and costs; the engine works out the runway from that.
          </span>
        </label>
      )}
      {kind === "price" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Price cut (%)
          <input name="cut" inputMode="decimal" value={cut} onChange={(event) => setCut(event.target.value)} required className={input} />
        </label>
      )}
      {kind === "launch" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          What they launched
          <input name="feature" value={feature} onChange={(event) => setFeature(event.target.value)} required maxLength={120} className={input} />
        </label>
      )}
      {kind === "funding" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Round size (millions of US dollars)
          <input name="amountMillions" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required className={input} />
        </label>
      )}

      {state?.error && <p role="alert" id="stage-error" className="text-sm text-neg">{state.error}</p>}
      <button type="submit" disabled={pending} className="cursor-pointer self-start rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60">
        {pending ? "Starting…" : happened ? "Run and add to History" : "Run with this change"}
      </button>
    </form>
  );
}
