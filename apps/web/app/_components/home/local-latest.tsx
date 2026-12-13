"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { briefSchema, type Chain } from "@engine/schemas";
import { BriefView } from "../brief/brief-view";
import { useRun } from "../run/use-run";
import { onActiveRunChange, readLastRun, type LastRun } from "@/lib/active-run";
import * as f from "@/lib/format";

/**
 * Home when nothing is stored: the last run that finished in this browser, read from the run
 * itself. `empty` is shown when this browser has no finished run.
 */
export function LocalLatest({ library, empty }: { library: Chain[]; empty: ReactNode }) {
  const [last, setLast] = useState<LastRun | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setLast(readLastRun());
    read();
    return onActiveRunChange(read);
  }, []);
  if (last === undefined) return <p aria-busy="true" className="text-sm text-muted">Looking for your last run…</p>;
  if (last === null) return empty;
  return <LocalRun key={last.sessionId} last={last} library={library} empty={empty} />;
}

function LocalRun({ last, library, empty }: { last: LastRun; library: Chain[]; empty: ReactNode }) {
  const { agent, state, loading } = useRun(last.sessionId);
  const when = new Date(last.finishedAt);
  const runHref = `/runs/${encodeURIComponent(last.sessionId)}`;
  const banner = (
    <p role="status" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" data-testid="last-run">
      <span className="font-semibold">Last run: {f.dateTime(when, null)}</span>{" "}
      <span className="text-muted">({f.ago(when)}{state.sample ? ", sample data" : ""}).</span>{" "}
      <Link className="underline underline-offset-4" href={runHref}>See its steps</Link>
      <span className="text-muted"> · Shown from this browser only: nothing is stored without a Blob store.</span>
    </p>
  );
  if (loading) return <>{banner}<p aria-busy="true" className="text-sm text-muted">Loading the brief from your last run…</p></>;
  // The run can no longer be read (it expired, or this is a different deployment): fall back.
  if (!state.started && agent.error) return empty;
  if (state.brief === null) {
    return (
      <>
        {banner}
        <p role="status" className="rounded-lg border border-border bg-background p-4 font-medium">
          {state.noChanges && state.baselineRunway !== null
            ? `No material changes in that run; your runway is unchanged at ${f.months(state.baselineRunway)}.`
            : "That run did not build a brief."}
        </p>
        {empty}
      </>
    );
  }
  const parsed = briefSchema.safeParse(state.brief);
  if (!parsed.success) return <>{banner}{empty}</>;
  return (
    <>
      {banner}
      <BriefView
        brief={parsed.data}
        status={state.published !== null ? "published" : "draft"}
        permalink={`${runHref}/brief`}
        library={library}
        canAsk
        sessionId={last.sessionId}
      />
    </>
  );
}
