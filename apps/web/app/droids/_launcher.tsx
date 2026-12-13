"use client";

import { useState } from "react";
import { useEveAgent } from "eve/react";
import { openInteractions } from "eve/events";

type StepState = "waiting" | "running" | "done" | "failed" | "skipped";
type Progress = {
  runId: string;
  droid: string;
  title: string;
  steps: { id: string; label: string; state: StepState; seconds?: number }[];
  changedFiles: string[];
  checks: string;
  checksPassed: boolean | null;
  prUrl: string | null;
  prNumber: number | null;
  outcome: "running" | "opened" | "no_changes" | "failed";
  error: string | null;
};

const ICON: Record<StepState, string> = { waiting: "○", running: "◌", done: "✓", failed: "✕", skipped: "–" };

export function DroidLauncher({ enabled }: { enabled: boolean }) {
  const agent = useEveAgent();
  const [droid, setDroid] = useState<"add-competitor" | "add-chain">("add-competitor");
  const [name, setName] = useState("");
  const [pricingUrl, setPricingUrl] = useState("");
  const [details, setDetails] = useState("");
  const [sendError, setSendError] = useState("");

  const busy = agent.status === "busy";
  const pending = openInteractions(agent.view).filter(
    (item) => item.request.kind !== "sign-in" && item.answer === undefined,
  );

  // Latest progress per Droid run, in the order the runs started.
  const runs = new Map<string, Progress>();
  const replies: string[] = [];
  for (const message of agent.messages) {
    for (const part of message.parts) {
      if (part.type === "data" && part.kind === "droid") {
        const p = part.value as Progress;
        runs.set(p.runId, p);
      }
      if (part.type === "text" && message.role === "assistant" && part.text.trim()) replies.push(part.text);
    }
  }

  const ready =
    droid === "add-competitor" ? name.trim() !== "" && /^https?:\/\//.test(pricingUrl.trim()) : details.trim().length > 10;

  async function start() {
    setSendError("");
    const request =
      droid === "add-competitor"
        ? `Add competitor ${name.trim()}. Pricing page: ${pricingUrl.trim()}.${details.trim() ? ` ${details.trim()}` : ""}`
        : details.trim();
    try {
      await agent.send(`[Droid dashboard] Run the ${droid} Droid for this request: ${request}`);
    } catch {
      setSendError("Could not reach the agent. Try again.");
    }
  }

  const input = "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";
  const button = "cursor-pointer rounded-lg px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div>
        <h2 className="text-xl font-semibold">Start a Droid</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Runs the Droid now and opens a pull request on GitHub. You confirm before it starts.
        </p>
      </div>

      {!enabled && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Starting Droids from the website is off. Set <code className="font-mono">DROID_FROM_WEB=on</code> on the
          deployment to turn it on, or post the request on the Board.
        </p>
      )}

      <form
        className="grid gap-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void start();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Droid
          <select value={droid} onChange={(e) => setDroid(e.target.value as typeof droid)} className={input}>
            <option value="add-competitor">add-competitor</option>
            <option value="add-chain">add-chain</option>
          </select>
        </label>
        {droid === "add-competitor" ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              Competitor
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="tl;dv" className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Pricing page
              <input
                value={pricingUrl}
                onChange={(e) => setPricingUrl(e.target.value)}
                placeholder="https://tldv.io/pricing"
                className={input}
              />
            </label>
          </>
        ) : (
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            Chain rule
            <input
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Competitor offers a free tier: growth −1.5 pts for 3 months"
              className={input}
            />
          </label>
        )}
        <button type="submit" disabled={!enabled || !ready || busy} className={`${button} bg-foreground text-background`}>
          Run Droid
        </button>
      </form>

      {pending.map(({ interactionId, request }) => (
        <fieldset key={interactionId} className="rounded-lg border-2 border-amber-500 p-4">
          <legend className="px-1 text-sm font-semibold">Confirm</legend>
          <p>{request.prompt}</p>
          <div className="mt-3 flex gap-3">
            {request.options?.map((option, i) => (
              <button
                key={option.id}
                type="button"
                className={`${button} ${i === 0 ? "bg-foreground text-background" : "border border-zinc-300 dark:border-zinc-700"}`}
                onClick={() => void agent.respond([{ interactionId, optionId: option.id }])}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      {[...runs.values()].reverse().map((run) => (
        <RunCard key={run.runId} run={run} />
      ))}

      {busy && runs.size === 0 && pending.length === 0 && <p className="text-sm text-zinc-500">Working…</p>}
      {replies.length > 0 && !busy && (
        <p className="whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">{replies[replies.length - 1]}</p>
      )}
      {(sendError || agent.error) && (
        <p className="text-sm text-red-600 dark:text-red-400">{sendError || agent.error?.message}</p>
      )}
    </section>
  );
}

function RunCard({ run }: { run: Progress }) {
  const headline =
    run.outcome === "opened"
      ? `PR #${run.prNumber} opened`
      : run.outcome === "no_changes"
        ? "No change needed"
        : run.outcome === "failed"
          ? "Failed"
          : "Running";
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <div className="font-medium">{run.title}</div>
          <div className="font-mono text-xs text-zinc-500">
            {run.droid} · {run.runId}
          </div>
        </div>
        <div className={run.outcome === "failed" ? "text-red-600 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}>
          {run.outcome === "running" ? <span className="animate-pulse">{headline}</span> : headline}
        </div>
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        {run.steps.map((s) => (
          <li
            key={s.id}
            className={
              s.state === "failed"
                ? "text-red-600 dark:text-red-400"
                : s.state === "running"
                  ? "animate-pulse font-medium"
                  : s.state === "done"
                    ? ""
                    : "text-zinc-400"
            }
          >
            <span className="inline-block w-5 font-mono">{ICON[s.state]}</span>
            {s.label}
            {s.seconds !== undefined && <span className="text-zinc-500"> · {s.seconds}s</span>}
          </li>
        ))}
      </ol>
      {run.changedFiles.length > 0 && (
        <p className="text-sm">
          Changed: {run.changedFiles.map((f) => <code key={f} className="mr-2 font-mono text-xs">{f}</code>)}
        </p>
      )}
      {run.checks && (
        <pre className="max-h-48 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-900">{run.checks}</pre>
      )}
      {run.error && <pre className="max-h-40 overflow-auto text-xs text-red-600 dark:text-red-400">{run.error}</pre>}
      {run.prUrl && (
        <a href={run.prUrl} target="_blank" rel="noreferrer" className="text-sm font-medium underline underline-offset-4">
          Open pull request #{run.prNumber} on GitHub →
        </a>
      )}
    </div>
  );
}
