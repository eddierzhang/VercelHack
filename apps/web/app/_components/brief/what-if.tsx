"use client";

import { useState } from "react";
import { runItem } from "@engine/engine";
import type { Brief, Chain } from "@engine/schemas";
import { AssumedBadge } from "../ui/badges";
import { Section } from "../ui/section";
import { Trace } from "../ui/trace";
import { ChainRow } from "./chain-row";
import * as f from "@/lib/format";
import type { WhatIf } from "@/lib/what-if";

const EXAMPLES = ["What if they cut prices by 50%?", "What if a frontier lab ships this feature?", "What if model prices fall?"];

/** Ask a what-if in words. The answer is another chain, run in the browser on your numbers. */
export function WhatIfBox({ brief, library, value, onChange, canAsk }: {
  brief: Brief;
  library: readonly Chain[];
  value: WhatIf | null;
  onChange: (next: WhatIf | null) => void;
  canAsk: boolean;
}) {
  const [text, setText] = useState(value?.question ?? "");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");

  async function ask(question: string) {
    setText(question);
    setPending(true);
    setProblem("");
    try {
      const response = await fetch("/api/what-if", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setProblem(data.error ?? "The what-if could not be read. Try again.");
      else onChange(data as WhatIf);
    } catch {
      setProblem("The what-if could not be sent. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const chain = value ? library.find((c) => c.trigger === value.trigger) : undefined;
  const item = value && chain ? { id: "what-if", trigger: chain.trigger, params: value.params, overrides: value.overrides } : null;
  const result = item && chain ? runItem(brief.profile, [chain], item) : null;

  return (
    <Section id="what-if" title="What if…" aside="A scenario you choose, run on your numbers. Compared with your baseline." className="no-print">
      {canAsk ? (
        <>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim() !== "" && !pending) void ask(text.trim());
            }}
          >
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-label="Your what-if question"
              placeholder="What if…"
              maxLength={300}
              className="min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm"
            />
            <button type="submit" disabled={pending || text.trim() === ""} className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm font-medium disabled:opacity-60">
              {pending ? "Reading…" : "Run it"}
            </button>
          </form>
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" disabled={pending} onClick={() => void ask(example)} className="cursor-pointer rounded-full border border-border px-3 py-1 text-xs disabled:opacity-60">
                {example}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">
          <a className="underline" href="/sign-in">Sign in</a> to ask a what-if: reading the question uses your team&apos;s analyst.
        </p>
      )}
      {problem && <p role="alert" className="mt-2 text-sm text-neg">{problem}</p>}
      {value && chain && item && result && (
        <div className="mt-3 rounded-lg border border-border p-3" data-testid="what-if-result" aria-live="polite">
          <p className="text-sm">
            <span className="font-medium">How this was read:</span> {value.reading || `As the “${chain.name}” chain.`}
          </p>
          <p className="mt-1 mb-2 font-medium">
            Your runway would be{" "}
            <Trace
              title="How this what-if was worked out"
              rows={[
                { label: "Your baseline runway", value: f.months(result.runwayBefore) },
                { label: "Chain applied", value: result.chainName },
                ...Object.entries(result.params).map(([name, v]) => ({ label: f.label(name), value: f.pct(v), note: "Taken from your question." })),
                ...result.assumptions.map((a) => ({ label: f.label(a.name), value: f.assumptionValue(a.name, a.value), note: a.why, badge: <AssumedBadge /> })),
              ]}
            >
              {f.monthsRange(result.runwayAfter, result.runwayRange)}
            </Trace>{" "}
            ({f.monthsChange(result.runwayDelta)} from your baseline)
          </p>
          <ChainRow brief={{ ...brief, chains: [chain] }} chain={chain} item={item} result={result} />
          <button type="button" className="mt-2 cursor-pointer text-xs underline" onClick={() => onChange(null)}>
            Clear this what-if
          </button>
        </div>
      )}
    </Section>
  );
}
