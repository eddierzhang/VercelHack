"use client";

import { useState, useTransition } from "react";
import { startRun } from "@/app/actions";

/** Each button creates a run and goes straight to its page. */
export function RunButtons({ primary }: { primary: "sample" | "live" }) {
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<"sample" | "live" | null>(null);
  const [problem, setProblem] = useState("");
  const run = (kind: "sample" | "live") => {
    setWhich(kind);
    setProblem("");
    start(async () => {
      const result = await startRun(kind);
      if (result?.error) setProblem(result.error);
    });
  };
  const style = (kind: "sample" | "live") =>
    `cursor-pointer rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
      kind === primary ? "bg-foreground text-background" : "border border-border"
    }`;
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={pending} className={style("sample")} onClick={() => run("sample")}>
          {pending && which === "sample" ? "Starting…" : "See it with sample data"}
        </button>
        <button type="button" disabled={pending} className={style("live")} onClick={() => run("live")}>
          {pending && which === "live" ? "Starting…" : "Run this week's radar"}
        </button>
      </div>
      {problem && <p role="alert" className="mt-2 text-sm text-neg">{problem}</p>}
    </div>
  );
}
