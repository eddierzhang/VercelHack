"use client";

import Link from "next/link";
import { briefSchema, type Chain } from "@engine/schemas";
import { BriefView } from "../brief/brief-view";
import { useRun } from "./use-run";

/** The brief a run built, read from the run itself: a draft until approved, and the only copy when nothing is stored. */
export function RunBrief({ sessionId, library }: { sessionId: string; library: Chain[] }) {
  const { state, loading } = useRun(sessionId);
  const back = (
    <p className="no-print mb-3 text-sm">
      <Link className="underline underline-offset-4" href={`/runs/${encodeURIComponent(sessionId)}`}>
        ← Back to the run
      </Link>
    </p>
  );
  if (loading) return <p aria-busy="true" className="text-muted">Loading the brief from its run…</p>;
  if (state.brief === null) {
    return (
      <>
        {back}
        <p role="status">No data yet: this run has not built a brief.</p>
      </>
    );
  }
  const parsed = briefSchema.safeParse(state.brief);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return (
      <>
        {back}
        <div role="alert" className="rounded-lg border border-neg p-4">
          <h1 className="text-lg font-semibold">This brief cannot be shown</h1>
          <p className="mt-1 text-sm">It was built in a shape this version of the app does not read, so no figures are shown rather than risk showing wrong ones.</p>
          <p className="mt-1 text-sm text-muted">Detail: {issue?.path.join(".") || "brief"}: {issue?.message}</p>
        </div>
      </>
    );
  }
  const published = state.approval?.status === "approved" && state.published !== null;
  return (
    <>
      {back}
      <BriefView
        brief={parsed.data}
        status={published ? "published" : "draft"}
        library={library}
        canAsk
        sessionId={sessionId}
        downloadHref={state.published?.stored && state.runId ? `/briefs/${state.runId}/download` : undefined}
      />
    </>
  );
}
