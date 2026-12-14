"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { briefSchema } from "@engine/schemas";
import { headlineOf } from "@engine/brief";
import { useRouter } from "next/navigation";
import { newRunHref } from "@/lib/start-run";
import { SampleBadge } from "../ui/badges";
import { HeroRunway } from "../ui/hero";
import { Section, SectionBoundary } from "../ui/section";
import { useRun } from "./use-run";
import { changeWord } from "@/lib/brief-model";
import * as f from "@/lib/format";
import { STEP_KEYS, STEP_WORDS, type RunState, type Step, type StepKey, type StepStatus } from "@/lib/run-reducer";

const STATUS: Record<StepStatus, { icon: string; word: string; tone: string }> = {
  waiting: { icon: "○", word: "Waiting", tone: "text-muted" },
  running: { icon: "◔", word: "Running", tone: "text-accent" },
  done: { icon: "✓", word: "Done", tone: "text-pos" },
  failed: { icon: "✕", word: "Failed", tone: "text-neg" },
};

export function RunView({ sessionId }: { sessionId: string }) {
  const { agent, state, loading } = useRun(sessionId);
  const router = useRouter();
  const [restarting, startRestart] = useTransition();
  const briefHref = state.published?.stored && state.runId ? `/briefs/${state.runId}` : `/runs/${encodeURIComponent(sessionId)}/brief`;
  const draft = briefSchema.safeParse(state.brief);
  const headline = draft.success ? headlineOf(draft.data) : null;
  const headlineText =
    draft.success && headline
      ? headline.combined
        ? `Your runway is ${f.months(headline.combined.runwayAfter)}, ${f.monthsChange(headline.combined.runwayDelta)} from your baseline, after this week's ${headline.combined.count} changes together`
        : headline.worst
        ? `Your runway is ${f.monthsRange(headline.worst.result.runwayAfter, headline.worst.result.runwayRange)}, ${f.monthsChange(headline.worst.result.runwayDelta)} from your baseline, after ${headline.worst.signal.competitor}'s ${changeWord(headline.worst.signal.type)}`
        : `No material changes; your runway is unchanged at ${f.months(draft.data.baselineRunway)}`
      : null;

  if (loading) return <RunSkeleton />;
  if (!state.started && agent.error) {
    return (
      <div role="alert" className="rounded-lg border border-neg p-4">
        <h1 className="text-lg font-semibold">This run could not be loaded</h1>
        <p className="mt-1 text-sm">Either it does not exist, or the connection to the analyst dropped. Reload to try again.</p>
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer">Technical detail</summary>
          <pre className="mt-1 whitespace-pre-wrap">{agent.error.message}</pre>
        </details>
      </div>
    );
  }

  const runAgain = (
    <button
      type="button"
      disabled={restarting}
      className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm font-medium disabled:opacity-60"
      onClick={() => startRestart(() => router.push(newRunHref(state.sample ? "sample" : "live")))}
    >
      {restarting ? "Starting…" : "Run again"}
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase">
          {state.sample ? "Sample run" : "This week's run"}
          {state.sample && <SampleBadge />}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          {state.error
            ? "This run did not finish"
            : state.finished
              ? state.noChanges
                ? "Nothing material changed this week"
                : state.published
                  ? "Your brief is published"
                  : "This run ended without publishing a brief"
              : "Your run is in progress"}
        </h1>
        <details className="mt-1 text-xs text-muted">
          <summary className="cursor-pointer">Run details</summary>
          <p className="mt-1 font-mono">run {state.runId ?? "not assigned yet"} · session {sessionId}</p>
        </details>
      </header>

      {state.finished && state.noChanges && state.baselineRunway !== null && (
        <p role="status" className="rounded-lg border border-border bg-card p-3 font-medium">
          No material changes; your runway is unchanged at {f.months(state.baselineRunway)}.
        </p>
      )}

      {state.finished && !state.error && state.published && (
        <div role="status" className="rounded-xl border-2 border-foreground/15 bg-background p-4 shadow-sm" data-testid="run-result">
          {headline?.worst && (
            <div className="mb-3">
              <p className="mb-2 text-sm font-medium text-muted">
                {headline.combined
                  ? `Your runway after this week's ${headline.combined.count} changes together`
                  : `Your runway after ${headline.worst.signal.competitor}'s ${changeWord(headline.worst.signal.type)}`}
              </p>
              <HeroRunway
                value={headline.combined?.runwayAfter ?? headline.worst.result.runwayAfter}
                range={headline.combined ? undefined : headline.worst.result.runwayRange}
                delta={headline.combined?.runwayDelta ?? headline.worst.result.runwayDelta}
                compared="from your baseline"
              />
            </div>
          )}
          <p className="flex flex-wrap items-center gap-3 font-medium">
            <Link className="rounded-lg bg-foreground px-4 py-2 text-background" href={briefHref}>
              Open your brief
            </Link>
            <span className="text-sm font-normal text-muted">Published. Every step behind this figure is in the brief.</span>
          </p>
          {!state.published.stored && (
            <p className="mt-1 text-sm text-muted">
              No Blob store is connected, so this brief is visible only from this run and is not added to your history.
            </p>
          )}
        </div>
      )}
      {state.error && (
        <div role="alert" className="rounded-lg border border-neg p-3">
          <p className="font-medium">{state.error}</p>
          <p className="mt-1 text-sm">{state.published ? "The brief was published before the run stopped." : "Nothing was published."} Your earlier briefs are unchanged.</p>
          <div className="mt-2">{runAgain}</div>
        </div>
      )}
      {agent.error && state.started && !state.finished && (
        <p role="alert" className="text-sm text-neg">The live connection dropped. The run carries on; reload to catch up.</p>
      )}

      <Section id="steps" title="Steps of this run" aside="Each step shows its time; raw detail is behind an expand.">
      <ol className="flex flex-col pl-3" aria-label="Steps of this run">
        {STEP_KEYS.map((key, index) => (
          <StepRow key={key} index={index} name={STEP_WORDS[key]} step={state.steps[key]} skipped={state.finished && state.steps[key].status === "waiting"}>
            <SectionBoundary name={STEP_WORDS[key]}>
              <StepBody stepKey={key} state={state} headline={headlineText} previewHref={briefHref} />
            </SectionBoundary>
          </StepRow>
        ))}
      </ol>
      </Section>

      {state.added.length > 0 && (
        <Section id="added" title="Added to your watchlist by this scan" aside="Without review.">
          <div className="text-sm" data-testid="added-competitors">
          <ul className="list-disc pl-5">
            {state.added.map((a) => (
              <li key={a.id}>
                <span className="font-medium">{a.name}</span>: {a.why}{" "}
                <a className="break-all underline" href={a.pricingUrl} target="_blank" rel="noreferrer">{a.pricingUrl}</a>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-muted">
            Their pages are compared from the next scan on. <Link className="underline" href="/watch#added">See or remove them on the Watchlist</Link>.
          </p>
          </div>
        </Section>
      )}

      {state.reply && state.finished && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">The analyst&apos;s closing note</summary>
          <p className="mt-1 whitespace-pre-wrap">{state.reply}</p>
        </details>
      )}
    </div>
  );
}

function StepRow({ index, name, step, skipped, children }: { index: number; name: string; step: Step; skipped: boolean; children: ReactNode }) {
  const status = STATUS[step.status];
  return (
    <li className="relative border-l-2 border-border pb-5 pl-6 last:border-transparent last:pb-0">
      <span aria-hidden className={`absolute top-0 -left-[13px] flex size-6 items-center justify-center rounded-full border-2 border-current bg-background text-sm font-bold ${status.tone}`}>
        {status.icon}
      </span>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-semibold">
          <span className="text-muted">{index + 1}.</span> {name}
        </h2>
        <p className={`text-sm font-medium ${status.tone}`} data-testid={`step-${index + 1}-status`}>
          {skipped ? "Not needed this week" : status.word}
          <Elapsed step={step} />
        </p>
      </div>
      <div className="mt-1 text-sm">{children}</div>
      {step.error && (
        <details className="mt-1 text-xs text-muted">
          <summary className="cursor-pointer">Raw error</summary>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap">{step.error}</pre>
        </details>
      )}
      {(step.input !== null || step.output !== null) && (
        <details className="mt-1 text-xs text-muted">
          <summary className="cursor-pointer">Raw input and output</summary>
          <pre className="mt-1 max-h-72 overflow-auto rounded border border-border bg-card p-2 whitespace-pre-wrap">
            {JSON.stringify({ input: step.input, output: step.output }, null, 1)}
          </pre>
        </details>
      )}
    </li>
  );
}

function Elapsed({ step }: { step: Step }) {
  const [now, setNow] = useState<number | null>(null);
  const ticking = step.startedAt !== null && step.endedAt === null && step.status === "running";
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  if (step.startedAt === null) return null;
  const end = step.endedAt ?? (ticking ? now : null);
  if (end === null) return null;
  return <span className="font-normal text-muted"> · {f.elapsed(end - step.startedAt)}</span>;
}

function StepBody({ stepKey, state, headline, previewHref }: { stepKey: StepKey; state: RunState; headline: string | null; previewHref: string }) {
  const step = state.steps[stepKey];
  if (stepKey === "snapshot") {
    if (state.competitors.length === 0) return step.status === "waiting" ? null : <p className="text-muted">Starting the page checks…</p>;
    return (
      <ul className="flex flex-col gap-0.5">
        {state.competitors.map((c) => {
          const s = c.status === "failed" ? STATUS.failed : c.status === "done" ? STATUS.done : STATUS.running;
          return (
            <li key={c.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className={`font-medium ${s.tone}`}>
                <span aria-hidden>{s.icon}</span> {c.status === "failed" ? "Not checked" : c.status === "done" ? "Checked" : "Checking"}
              </span>
              <span className="font-medium">{c.name}</span>
              {c.detail && <span className="text-muted">{c.status === "failed" ? "could not be fetched; it will be listed under “Not checked this week”" : c.detail}</span>}
            </li>
          );
        })}
      </ul>
    );
  }
  if (stepKey === "decide") {
    if (step.status === "waiting") return null;
    if (step.status === "running") return <p className="text-muted">Reading what changed on each page and setting aside wording, layout and dates.</p>;
    return (
      <div className="flex flex-col gap-1">
        {state.kept.length === 0 ? (
          <p>No change was kept as material.</p>
        ) : (
          <ul className="list-disc pl-5">
            {state.kept.map((k) => (
              <li key={k.id}>
                <span className="font-medium">Kept:</span> {k.competitor}: {k.change}
              </li>
            ))}
          </ul>
        )}
        {state.dismissed.length > 0 && (
          <ul className="list-disc pl-5 text-muted">
            {state.dismissed.map((d, index) => (
              <li key={index}>
                <span className="font-medium">Set aside:</span> {d.competitor}, {d.page} page: {d.reason}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (stepKey === "chains") {
    if (step.status !== "done") return null;
    if (state.results.length === 0) return <p className="text-muted">No chain to run: nothing material changed.</p>;
    return (
      <ul className="list-disc pl-5">
        {state.results.map((r) => {
          const kept = state.kept.find((k) => k.id === r.id);
          return (
            <li key={r.id}>
              <span className="font-medium">{kept ? `${kept.competitor}: ` : "If a prediction happens: "}</span>
              {r.chain}: your runway {r.runway.replace("→", "to")}
            </li>
          );
        })}
        {state.combined.map((c) => (
          <li key={c.label} className="font-semibold" data-testid="combined-runway">
            {c.label} ({c.count}): your runway {c.runway.replace("→", "to")}
          </li>
        ))}
      </ul>
    );
  }
  if (stepKey === "brief") {
    if (step.status !== "done") return null;
    return (
      <p>
        {headline ?? "The draft is built."}{" "}
        <Link className="underline underline-offset-4" href={previewHref}>
          Open the full preview
        </Link>
      </p>
    );
  }
  if (step.status === "running") return <p className="text-muted">Publishing the brief…</p>;
  if (step.status === "done" && state.published) {
    return <p>{state.published.stored ? "Published and saved to your history." : "Published for this run only: no Blob store is connected."}</p>;
  }
  return null;
}

// Shaped like the run: a heading, then five timeline rows.
export function RunSkeleton() {
  const bar = "animate-pulse rounded bg-border/60";
  return (
    <div aria-busy="true" aria-label="Loading the run" className="flex flex-col gap-5">
      <div className={`${bar} h-4 w-32`} />
      <div className={`${bar} h-8 w-2/3`} />
      {STEP_KEYS.map((key) => (
        <div key={key} className="flex items-center gap-3">
          <div className={`${bar} size-6 rounded-full`} />
          <div className={`${bar} h-5 w-1/2`} />
        </div>
      ))}
    </div>
  );
}
