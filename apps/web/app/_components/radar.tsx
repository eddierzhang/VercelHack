"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useEveAgent, type EveMessagePart } from "eve/react";
import { activeTurn, openInteractions } from "eve/events";
import type { ClientSessionState, SessionStreamEvent } from "eve/client";

const STORAGE_KEY = "runway-radar-session";

type Saved = { events?: readonly SessionStreamEvent[]; session?: ClientSessionState };
type Brief = { runId: string; url: string | null; html: string };
type ToolPart = Extract<EveMessagePart, { type: "tool" }>;

const STEP_NAMES: Record<string, string> = {
  snapshot_competitors: "Check competitors' pages",
  run_chains: "Work out the runway impact",
  build_brief: "Build the brief",
  publish_brief: "Publish the brief",
};

const STATE_NAMES: Record<string, string> = {
  streaming: "Starting",
  requested: "Starting",
  approval: "Waiting for your approval",
  blocked: "Waiting",
  running: "Running",
  completed: "Done",
  failed: "Failed",
  rejected: "Declined",
  cancelled: "Cancelled",
};

// Loads the saved session after mount, so the server and first client render match.
export function Radar() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let loaded: Saved = {};
    try {
      loaded = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Saved;
    } catch {
      // Unreadable or blocked storage: start fresh.
    }
    setSaved(loaded);
  }, []);

  if (saved === null) return <p className="text-zinc-500">Loading…</p>;
  return (
    <RadarSession
      key={generation}
      saved={saved}
      onReset={() => {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // Nothing to clear.
        }
        setSaved({});
        setGeneration((n) => n + 1);
      }}
    />
  );
}

function RadarSession({ saved, onReset }: { saved: Saved; onReset: () => void }) {
  const agent = useEveAgent({
    initialEvents: saved.events ?? [],
    initialSession: saved.session,
    resume: saved.session !== undefined,
  });
  const [question, setQuestion] = useState("");
  const [sendError, setSendError] = useState("");

  useEffect(() => {
    if (agent.session === undefined) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ events: agent.events, session: agent.session }));
    } catch {
      // Storage is full or blocked: the run still works, it just won't survive a reload.
    }
  }, [agent.events, agent.session]);

  const resuming = agent.status === "resuming";
  const busy = agent.status === "busy";
  const turnOpen = activeTurn(agent.view) !== undefined;
  const started = agent.messages.length > 0;
  const pending = openInteractions(agent.view).filter(
    (item) => item.request.kind !== "sign-in" && item.answer === undefined,
  );

  let brief: Brief | null = null;
  for (const message of agent.messages) {
    for (const part of message.parts) {
      if (part.type === "data" && part.kind === "brief") brief = part.value as Brief;
    }
  }

  async function send(text: string) {
    setSendError("");
    try {
      await agent.send(text);
    } catch {
      setSendError("Could not reach the agent. Check your connection and try again.");
    }
  }

  const button =
    "cursor-pointer rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
  const primary = `${button} bg-foreground text-background`;
  const secondary = `${button} border border-zinc-300 dark:border-zinc-700`;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-wrap items-center gap-3">
        <button className={primary} disabled={busy || resuming} onClick={() => send("Run a demo of this week's Runway Radar.")}>
          Run the demo
        </button>
        <button className={secondary} disabled={busy || resuming} onClick={() => send("Run this week's Runway Radar.")}>
          Run this week&apos;s radar
        </button>
        {turnOpen && (
          <button className={secondary} onClick={() => void agent.cancel()}>
            Stop
          </button>
        )}
        {started && (
          <button className={`${button} text-zinc-500 underline underline-offset-4`} onClick={onReset}>
            Start over
          </button>
        )}
      </section>

      {!started && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The demo uses recorded changes from three fictional competitors and takes a minute or two. The
          weekly radar fetches the live pages of the competitors in{" "}
          <code className="font-mono">competitors.json</code>.{" "}
          <a className="underline underline-offset-4" href="/brief.html">
            See a sample brief
          </a>
          .
        </p>
      )}

      {started && (
        <section className="flex flex-col gap-3" aria-live="polite">
          {agent.messages.map((message) => (
            <div key={message.id} className="flex flex-col gap-3">
              {message.parts.map((part, index) => {
                if (part.type === "text" && part.text.trim() !== "") {
                  return message.role === "user" ? (
                    <p key={part.id ?? index} className="self-end rounded-lg bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-800">
                      {part.text}
                    </p>
                  ) : (
                    <div key={part.id ?? index} className="whitespace-pre-wrap leading-7">
                      {formatText(part.text)}
                    </div>
                  );
                }
                if (part.type === "tool" && part.kind !== "control") {
                  return <Step key={part.callId} part={part} />;
                }
                return null;
              })}
            </div>
          ))}
          {busy && pending.length === 0 && <p className="text-sm text-zinc-500">Working…</p>}
          {resuming && <p className="text-sm text-zinc-500">Reconnecting to your last run…</p>}
        </section>
      )}

      {pending.map(({ interactionId, request }) => (
        <fieldset
          key={interactionId}
          disabled={resuming}
          className="rounded-lg border-2 border-amber-500 p-4"
        >
          <legend className="px-1 text-sm font-semibold">
            {request.kind === "approval" ? "Approval needed" : "Question"}
          </legend>
          <p>{request.prompt}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {request.options?.map((option, index) => (
              <button
                key={option.id}
                type="button"
                className={index === 0 ? primary : secondary}
                onClick={() => void agent.respond([{ interactionId, optionId: option.id }])}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      {(sendError || agent.error) && (
        <p className="text-red-600 dark:text-red-400">
          {sendError || `Something went wrong: ${agent.error?.message ?? "unknown error"}`}
        </p>
      )}

      {brief && (
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-semibold">This run&apos;s brief</h2>
            {brief.url && (
              <a className="text-sm underline underline-offset-4" href={brief.url} target="_blank" rel="noreferrer">
                Open in a new tab
              </a>
            )}
          </div>
          <iframe
            title={`Runway Radar brief ${brief.runId}`}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={brief.html.replace(/<head>/i, '<head><base href="/" target="_blank">')}
            className="h-[70vh] w-full rounded-lg border border-zinc-300 bg-white dark:border-zinc-700"
          />
        </section>
      )}

      {started && (
        <form
          className="flex gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const text = question.trim();
            if (text === "" || resuming) return;
            setQuestion("");
            void send(text);
          }}
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={resuming}
            aria-label="Ask a follow-up question"
            placeholder="Ask a follow-up, e.g. what if they cut prices by 50%?"
            className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
          />
          <button type="submit" className={secondary} disabled={resuming || question.trim() === ""}>
            Ask
          </button>
        </form>
      )}
    </div>
  );
}

function Step({ part }: { part: ToolPart }) {
  const working = ["streaming", "requested", "running", "blocked"].includes(part.state);
  const bad = ["failed", "rejected", "cancelled"].includes(part.state);
  const detail = part.state === "failed" ? errorText(part.error) : "";
  // The agent's own file reads and shell commands: shown, but quieter than the four radar steps.
  if (!(part.name in STEP_NAMES)) {
    return (
      <p className={`truncate px-3 text-xs ${bad ? "text-red-600 dark:text-red-400" : "text-zinc-500"}`}>
        {part.label ?? part.name}
        {bad ? ` · ${STATE_NAMES[part.state] ?? part.state}` : ""}
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
      <div className="flex items-center justify-between gap-4">
        <span className="min-w-0 truncate font-medium">{STEP_NAMES[part.name] ?? part.label ?? part.name}</span>
        <span
          className={
            bad
              ? "shrink-0 text-red-600 dark:text-red-400"
              : working
                ? "shrink-0 animate-pulse text-zinc-500"
                : "shrink-0 text-zinc-500"
          }
        >
          {STATE_NAMES[part.state] ?? part.state}
        </span>
      </div>
      {detail && <p className="mt-1 text-red-600 dark:text-red-400">{detail}</p>}
    </div>
  );
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return "";
}

// The agent writes light Markdown. Show bold, links and bare URLs; leave the rest as text.
function formatText(text: string): ReactNode[] {
  const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|(https?:\/\/[^\s)]+)/g;
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (match[1] !== undefined) {
      out.push(<strong key={at}>{match[1]}</strong>);
    } else {
      const href = match[3] ?? match[4]!;
      out.push(
        <a key={at} href={href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          {match[2] ?? href}
        </a>,
      );
    }
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
