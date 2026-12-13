"use client";

import { Dialog } from "radix-ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useEveAgent } from "eve/react";
import type { Brief } from "@engine/schemas";

const SUGGESTED = [
  "Which change matters most, and why?",
  "Which assumption moves my runway the most?",
  "What would have to be true for this to be worse?",
];

const RULES =
  "You are answering follow-up questions about one Runway Radar brief, given below as JSON. Answer in two to five plain sentences, " +
  "in the second person. Use only figures that appear in the brief; never work out a new runway, breakeven or cash figure, and " +
  "suggest the sliders or the what-if box for that instead. Do not recommend cutting prices, hiring or spending. " +
  "Whenever you rely on a change, cite it as [[signal:<id>]]; for an assumption, cite [[assumption:<trigger>.<name>]]; " +
  "for a prediction, [[prediction:<id>]]. Label predictions as speculation.";

/** Compact brief for the model: the long page text and month-by-month cash are left out. */
function contextOf(brief: Brief) {
  return {
    instructions: RULES,
    brief: {
      meta: brief.meta,
      baselineRunway: brief.baselineRunway,
      previous: brief.previous,
      signals: brief.signals.map(({ page: _page, ...signal }) => signal),
      results: brief.results.map(({ cash: _cash, ...result }) => result),
      predictions: brief.predictions,
      dismissed: brief.dismissed,
      notChecked: brief.notChecked,
      question: brief.question,
    },
  };
}

/** Turns [[signal:id]] style citations into links to that part of the brief. */
function withCitations(text: string, brief: Brief): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[\[(signal|assumption|prediction):([^\]]+)\]\]/g)) {
    const at = match.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const [kind, id] = [match[1]!, match[2]!];
    const label =
      kind === "signal"
        ? (brief.signals.find((s) => s.id === id)?.change ?? id)
        : kind === "prediction"
          ? (brief.predictions.find((p) => p.id === id)?.prediction ?? id)
          : id.split(".").pop()!;
    const href = kind === "assumption" ? `#assumption-${id.replace(".", "-")}` : `#${kind}-${id}`;
    out.push(
      <a key={at} href={href} className="rounded border border-border px-1 text-xs underline" title={`${kind}: ${label}`}>
        {kind}: {label.length > 40 ? `${label.slice(0, 40)}…` : label}
      </a>,
    );
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Follow-up questions about this brief. A side panel on wide screens and a bottom sheet on
 * narrow ones. It talks to the run's own session when there is one, so the analyst already
 * has the run in mind.
 */
export function BriefChat({ brief, sessionId, canAsk }: { brief: Brief; sessionId?: string; canAsk: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <Dialog.Trigger asChild>
        <button type="button" className="no-print fixed right-4 bottom-4 z-20 cursor-pointer rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
          Ask about this brief
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          onInteractOutside={(event) => event.preventDefault()}
          className="no-print fixed inset-x-0 bottom-0 z-30 flex h-[70vh] flex-col border-t border-border bg-background shadow-2xl lg:inset-x-auto lg:top-12 lg:right-0 lg:h-auto lg:w-96 lg:border-t-0 lg:border-l"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <Dialog.Title className="font-semibold">Ask about this brief</Dialog.Title>
            <Dialog.Close className="cursor-pointer rounded px-2 py-1 text-sm underline">Close</Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Follow-up questions, answered from this brief only.</Dialog.Description>
          {canAsk ? (
            <Conversation brief={brief} sessionId={sessionId} />
          ) : (
            <p className="p-4 text-sm">
              <a className="underline" href="/sign-in">Sign in</a> to ask follow-up questions: they are answered by your team&apos;s analyst.
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Conversation({ brief, sessionId }: { brief: Brief; sessionId?: string }) {
  const agent = useEveAgent(sessionId ? { initialSession: { sessionId, streamIndex: 0 }, resume: true } : {});
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  // With the run's session attached, everything before this panel opened is the run itself.
  const [skip, setSkip] = useState<number | null>(sessionId ? null : 0);
  useEffect(() => {
    if (skip === null && agent.status !== "resuming") setSkip(agent.messages.length);
  }, [agent.status, agent.messages.length, skip]);
  const end = useRef<HTMLDivElement>(null);
  const messages = skip === null ? [] : agent.messages.slice(skip);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, agent.status]);

  async function ask(question: string) {
    setProblem("");
    setText("");
    try {
      await agent.send(question, { clientContext: contextOf(brief) });
    } catch {
      setProblem("Your question did not go through. Try again.");
    }
  }
  const busy = agent.status !== "idle" || skip === null;

  return (
    <>
      <div className="flex-1 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-muted">Answers use only what is in this brief. Try:</p>
            {SUGGESTED.map((question) => (
              <button key={question} type="button" disabled={busy} onClick={() => void ask(question)} className="cursor-pointer rounded-lg border border-border px-3 py-2 text-left disabled:opacity-60">
                {question}
              </button>
            ))}
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} className="mb-3">
            {message.parts.map((part, index) =>
              part.type === "text" && part.text.trim() !== "" ? (
                message.role === "user" ? (
                  <p key={part.id ?? index} className="ml-8 rounded-lg bg-card px-3 py-2">{part.text}</p>
                ) : (
                  <p key={part.id ?? index} className="leading-6 whitespace-pre-wrap">{withCitations(part.text, brief)}</p>
                )
              ) : null,
            )}
          </div>
        ))}
        {agent.status === "busy" && <p className="text-muted">Thinking…</p>}
        {(problem || agent.error) && <p role="alert" className="text-neg">{problem || "The answer was interrupted. Ask again."}</p>}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() !== "" && !busy) void ask(text.trim());
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Your question about this brief"
          placeholder="Ask a question"
          className="min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm"
        />
        <button type="submit" disabled={busy || text.trim() === ""} className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm font-medium disabled:opacity-60">
          Ask
        </button>
      </form>
    </>
  );
}
