"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { onActiveRunChange, readActiveRun, readFailedRun, type ActiveRun } from "@/lib/active-run";

function useActiveRun() {
  const [run, setRun] = useState<ActiveRun | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const next = readActiveRun();
      // Keep the same object when nothing changed, so listeners do not re-render for nothing.
      setRun((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      setFailed(readFailedRun());
    };
    read();
    return onActiveRunChange(read);
  }, []);
  return { run, failed };
}

/** In the top bar: a run from this browser that is still going. */
export function ActiveRunBadge() {
  const { run } = useActiveRun();
  if (!run) return null;
  return (
    <Link
      href={`/runs/${encodeURIComponent(run.sessionId)}`}
      className="rounded-lg border border-border px-2 py-1 text-xs font-medium"
    >
      <span aria-hidden>◔ </span>A run is in progress
    </Link>
  );
}

/** On Home: the run buttons, replaced by a banner while a run is going. */
export function RunControls({ children }: { children: ReactNode }) {
  const { run, failed } = useActiveRun();
  return (
    <>
      {run ? (
        <p role="status" className="rounded-lg border border-warn bg-warn-bg p-3 text-sm font-medium text-warn">
          A run is in progress.{" "}
          <Link className="underline underline-offset-4" href={`/runs/${encodeURIComponent(run.sessionId)}`}>
            See how it is going
          </Link>
        </p>
      ) : (
        children
      )}
      {failed && !run && (
        <p role="status" className="text-sm">
          <span aria-hidden className="text-neg">✕ </span>
          Your last run did not finish, so the figure above is from the last brief that did.{" "}
          <Link className="underline underline-offset-4" href={`/runs/${encodeURIComponent(failed)}`}>
            See what went wrong
          </Link>
        </p>
      )}
    </>
  );
}
