"use client";

import { useEffect, useMemo } from "react";
import { useEveAgent } from "eve/react";
import { writeActiveRun, writeFailedRun } from "@/lib/active-run";
import { isActive, reduceRun, type RunEvent } from "@/lib/run-reducer";

/** Follows one run's session. The whole history is replayed on load, so a reload rebuilds the same view. */
export function useRun(sessionId: string) {
  const agent = useEveAgent({ initialSession: { sessionId, streamIndex: 0 }, resume: true });
  const state = useMemo(() => reduceRun(agent.events as unknown as RunEvent[]), [agent.events]);

  // Tell the top bar and Home about this run, but only when its standing actually changes:
  // the stream delivers many events a second.
  const standing =
    agent.status === "resuming"
      ? null
      : isActive(state)
        ? state.approval?.status === "open"
          ? "needs-approval"
          : "running"
        : state.finished
          ? state.error
            ? "failed"
            : "finished"
          : null;
  useEffect(() => {
    if (standing === "running" || standing === "needs-approval") writeActiveRun({ sessionId, status: standing });
    else if (standing === "failed" || standing === "finished") {
      writeActiveRun(null, sessionId);
      writeFailedRun(standing === "failed" ? sessionId : null);
    }
  }, [sessionId, standing]);

  // The stream stops following when nothing is in flight: just after the run is created, and
  // while it waits for an approval that may be answered elsewhere (the server action, or the
  // Board). Until the run has finished, check for new events every two seconds.
  const { status, resume } = agent;
  const finished = state.finished;
  useEffect(() => {
    if (status !== "idle" || finished) return;
    const timer = setTimeout(() => void resume().catch(() => undefined), 2000);
    return () => clearTimeout(timer);
  }, [status, finished, resume, agent.events.length]);

  return { agent, state, loading: agent.status === "resuming" && !state.started };
}
