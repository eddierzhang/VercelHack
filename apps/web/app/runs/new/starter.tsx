"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { startRun } from "@/app/actions";
import { RunSkeleton } from "@/app/_components/run/run-view";
import { newRunHref } from "@/lib/start-run";

type Result = Awaited<ReturnType<typeof startRun>>;
// One start per token, even when the effect runs twice (as it does in development).
const starting = new Map<string, Promise<Result>>();

export function Starter() {
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("kind");
  const kind = asked === "sample" || asked === "first" ? asked : "live";
  const token = params.get("t") ?? "";
  const [problem, setProblem] = useState<"" | "reloaded" | string>("");

  useEffect(() => {
    if (!token) {
      router.replace(newRunHref(kind));
      return;
    }
    const key = `run-start-${token}`;
    const known = sessionStorage.getItem(key);
    if (known && known !== "starting") {
      router.replace(`/runs/${encodeURIComponent(known)}`);
      return;
    }
    let promise = starting.get(token);
    if (!promise) {
      // The page was reloaded while this run was starting: do not start it a second time.
      if (known === "starting") {
        setProblem("reloaded");
        return;
      }
      sessionStorage.setItem(key, "starting");
      promise = startRun(kind);
      starting.set(token, promise);
    }
    let current = true;
    promise.then(
      (result) => {
        if ("sessionId" in result) {
          sessionStorage.setItem(key, result.sessionId);
          if (current) router.replace(`/runs/${encodeURIComponent(result.sessionId)}`);
        } else {
          sessionStorage.removeItem(key);
          if (current) setProblem(result.error);
        }
      },
      () => {
        sessionStorage.removeItem(key);
        if (current) setProblem("The run could not be started. Nothing was changed; try again in a moment.");
      },
    );
    return () => {
      current = false;
    };
  }, [kind, token, router]);

  if (problem) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{problem === "reloaded" ? "This run was already starting" : "Your run did not start"}</h1>
        <p role="alert" id="start-error" className="text-sm text-neg">
          {problem === "reloaded" ? "The page was reloaded while the run was starting, so it was not started again. It appears in the top bar once it is under way." : problem}
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="rounded-lg border border-border px-3 py-1.5 font-medium" href={newRunHref(kind)}>Try again</Link>
          <Link className="px-1 py-1.5 underline underline-offset-4" href="/">Back to the home page</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">{kind === "sample" ? "Sample run" : kind === "first" ? "Your first run" : "This week's run"}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight" data-testid="run-starting">Starting your run…</h1>
        <p className="mt-1 text-sm text-muted">{kind === "first" ? "Waking the analyst. It will pick your competitors from your description, then check their pages and recent news." : "Waking the analyst. The steps appear here as soon as it is ready, usually within a few seconds."}</p>
      </header>
      <RunSkeleton />
    </div>
  );
}
