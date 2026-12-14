import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RunwayChart } from "../_components/charts/runway-chart";
import { SpeculationBadge } from "../_components/ui/badges";
import { Section } from "../_components/ui/section";
import { Term } from "../_components/ui/trace";
import { SignalTable, type HistorySignal } from "./_history/signal-table";
import * as f from "@/lib/format";
import { hasStore, loadBrief, loadIndex, loadPredictions } from "@/lib/store";
import { profileChanges } from "@/lib/history-changes";
import { HORIZON } from "@engine/engine";
import type { Brief } from "@engine/schemas";

export default function HistoryPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">How your <Term name="runway" /> has moved</h1>
      <Suspense fallback={<div aria-busy="true" className="h-64 animate-pulse rounded bg-border/60" />}>
        <History />
      </Suspense>
    </main>
  );
}

async function History() {
  await connection();
  if (!hasStore()) {
    return (
      <div role="status" className="rounded-lg border border-warn bg-warn-bg p-4 text-sm text-warn">
        <p className="font-medium">No data yet, because nothing is being kept.</p>
        <p className="mt-1">
          History is built from saved briefs, and no Blob store is connected to this project. Until one is, a brief is visible only from
          the run that built it. Connect a private Vercel Blob store and your next published brief will appear here.
        </p>
        <p className="mt-2"><Link className="underline" href="/briefs/sample">See a brief with sample data</Link></p>
      </div>
    );
  }
  const index = (await loadIndex()).filter((entry) => !entry.demo);
  if (index.length === 0) {
    return <p className="text-sm text-muted">No data yet: no brief has been published. <Link className="underline" href="/">Run this week&apos;s radar</Link> to make the first.</p>;
  }
  const briefs = await Promise.all(index.slice(0, 26).map(async (entry) => ({ entry, loaded: await loadBrief(entry.runId) })));
  const signals: HistorySignal[] = briefs.flatMap(({ entry, loaded }) =>
    loaded?.ok
      ? loaded.brief.signals.map((s) => ({
          runId: entry.runId,
          id: s.id,
          competitor: s.competitor,
          type: s.type,
          change: s.change,
          date: s.date,
          runwayDelta: loaded.brief.results.find((r) => r.id === s.id)?.runwayDelta ?? null,
        }))
      : [],
  );
  const byRun = new Map(briefs.map(({ entry, loaded }) => [entry.runId, loaded?.ok ? loaded.brief : undefined]));
  const predictions = await loadPredictions();
  const groups = [
    { title: "Came true", items: predictions.filter((p) => p.status === "came true") },
    { title: "Missed", items: predictions.filter((p) => p.status === "missed") },
    { title: "Still open", items: predictions.filter((p) => p.status === "open") },
  ];
  // A prediction's id starts with the date of the brief that made it.
  const briefFor = (madeOn: string) => index.find((entry) => entry.runDate === madeOn)?.runId;

  return (
    <>
      <Section id="trend" title="Runway in each published brief">
        <RunwayChart points={[...index].reverse()} />
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Runway</th><th className="py-1 font-medium">Change from the brief before</th><th className="py-1 font-medium">What changed</th></tr>
          </thead>
          <tbody>
            {index.map((entry, i) => (
              <tr key={entry.runId} className="border-t border-border align-top">
                <td className="py-1"><Link className="underline underline-offset-4" href={`/briefs/${entry.runId}`}>{f.date(entry.runDate)}</Link></td>
                <td className="py-1 pr-3">
                  {entry.runway >= HORIZON ? <>{HORIZON}+ months <span className="block text-xs text-muted">cash does not run out</span></> : f.months(entry.runway)}
                </td>
                <td className="py-1">{index[i + 1] ? f.monthsChange(entry.runway - index[i + 1]!.runway) : "no earlier brief"}</td>
                <td className="py-1"><WhatChanged run={byRun.get(entry.runId)} before={index[i + 1] ? byRun.get(index[i + 1]!.runId) : undefined} first={!index[i + 1]} count={entry.changes} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="signals" title="Every change found">
        {signals.length === 0 ? <p className="text-sm text-muted">No change: no published brief has recorded a material change.</p> : <SignalTable signals={signals} />}
      </Section>

      <Section id="scorecard" title={<span className="flex items-center gap-2">How predictions turned out <SpeculationBadge /></span>}>
        {predictions.length === 0 ? (
          <p className="text-sm text-muted">No data yet: no prediction has been saved.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            {groups.map((group) => (
              <div key={group.title}>
                <h3 className="text-sm font-medium">{group.title} ({group.items.length})</h3>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {group.items.map((p) => {
                    const runId = briefFor(p.madeOn);
                    return (
                      <li key={p.id}>
                        <span className="font-medium">{p.competitor}:</span> {p.prediction}{" "}
                        {runId ? <Link className="text-muted underline" href={`/briefs/${runId}#predictions`}>{f.date(p.madeOn)}</Link> : <span className="text-muted">{f.date(p.madeOn)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

/** One History row's changes in words: each competitor change, and any company numbers that differ from the brief before. */
function WhatChanged({ run, before, first, count }: { run?: Brief; before?: Brief; first: boolean; count: number }) {
  if (!run) return <>{count === 0 ? "No competitor change" : `${count} competitor ${count === 1 ? "change" : "changes"}`}</>;
  const numbers = before ? profileChanges(before.profile, run.profile) : [];
  return (
    <ul className="flex flex-col gap-1">
      {run.signals.map((signal) => {
        const delta = run.results.find((r) => r.id === signal.id)?.runwayDelta;
        return (
          <li key={signal.id}>
            <span className="font-medium">{signal.competitor}:</span> {signal.change}
            {delta !== undefined && <span className="whitespace-nowrap text-muted"> ({f.monthsSigned(delta)})</span>}
          </li>
        );
      })}
      {numbers.length > 0 && (
        <li>
          <span className="font-medium">Company numbers changed:</span> {numbers.join("; ")}
        </li>
      )}
      {run.signals.length === 0 && numbers.length === 0 && (
        <li className="text-muted">
          {first ? "No competitor change found" : before ? "No competitor change found, and the same company numbers as the brief before" : "No competitor change found"}
        </li>
      )}
    </ul>
  );
}
