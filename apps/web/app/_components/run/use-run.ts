"use client";

import { useEffect, useMemo } from "react";
import { useEveAgent } from "eve/react";
import { writeActiveRun, writeFailedRun, writeLastRun } from "@/lib/active-run";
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
        ? "running"
        : state.finished
          ? state.error
            ? "failed"
            : "finished"
          : null;
  // When the run's last step ended, from the agent's own event times.
  const finishedAt = state.finished
    ? Math.max(0, ...Object.values(state.steps).map((step) => step.endedAt ?? 0)) || null
    : null;
  useEffect(() => {
    if (standing === "running") writeActiveRun({ sessionId, status: standing });
    else if (standing === "failed" || standing === "finished") {
      writeActiveRun(null, sessionId);
      writeFailedRun(standing === "failed" ? sessionId : null);
      if (standing === "finished" && finishedAt !== null) writeLastRun({ sessionId, finishedAt });
    }
  }, [sessionId, standing, finishedAt]);

  // The stream stops following when nothing is in flight, such as just after the run is
  // created. Until the run has finished, check for new events every two seconds.
  const { status, resume } = agent;
  const finished = state.finished;
  useEffect(() => {
    if (status !== "idle" || finished) return;
    const timer = setTimeout(() => void resume().catch(() => undefined), 2000);
    return () => clearTimeout(timer);
  }, [status, finished, resume, agent.events.length]);

  return { agent, state, loading: agent.status === "resuming" && !state.started };
}
