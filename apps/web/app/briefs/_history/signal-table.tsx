"use client";

import Link from "next/link";
import { useState } from "react";
import * as f from "@/lib/format";

export type HistorySignal = { runId: string; id: string; competitor: string; type: "price" | "launch" | "funding" | "other"; change: string; date: string; runwayDelta: number | null };

const TYPES = { price: "Price", launch: "Launch", funding: "Funding", other: "Other move" } as const;

/** Every change from every published brief, newest first, with filters. */
export function SignalTable({ signals }: { signals: HistorySignal[] }) {
  const [competitor, setCompetitor] = useState("");
  const [type, setType] = useState("");
  const competitors = [...new Set(signals.map((s) => s.competitor))].sort();
  const shown = signals.filter((s) => (competitor === "" || s.competitor === competitor) && (type === "" || s.type === type));
  const select = "rounded-lg border border-border bg-background px-2 py-1 text-sm";
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2">
          Competitor
          <select className={select} value={competitor} onChange={(e) => setCompetitor(e.target.value)}>
            <option value="">All</option>
            {competitors.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Type
          <select className={select} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All</option>
            {Object.entries(TYPES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">No change matches these filters.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Competitor</th><th className="py-1 font-medium">Type</th><th className="py-1 font-medium">Change</th><th className="py-1 text-right font-medium">Your runway, from baseline</th></tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={`${s.runId}-${s.id}`} className="border-t border-border align-top">
                <td className="py-1 pr-3 whitespace-nowrap">{f.date(s.date)}</td>
                <td className="py-1 pr-3">{s.competitor}</td>
                <td className="py-1 pr-3">{TYPES[s.type]}</td>
                <td className="py-1 pr-3">
                  <Link className="underline-offset-4 hover:underline" href={`/briefs/${s.runId}?open=${encodeURIComponent(s.id)}#signal-${s.id}`}>{s.change}</Link>
                </td>
                <td className="py-1 text-right font-medium whitespace-nowrap">{s.runwayDelta === null ? "no data" : f.monthsSigned(s.runwayDelta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
