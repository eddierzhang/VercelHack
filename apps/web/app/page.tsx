import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RunControls } from "./_components/active-run";
import { RunButtons } from "./_components/run-buttons";
import { SampleBadge } from "./_components/ui/badges";
import { HeroRunway } from "./_components/ui/hero";
import { Section } from "./_components/ui/section";
import { Term } from "./_components/ui/trace";
import * as f from "@/lib/format";
import { hasStore, loadBrief, loadIndex } from "@/lib/store";
import { baseline, profile } from "@/lib/workspace";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<HomeSkeleton />}>
        <HomeBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function HomeBody({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection(); // the headline is never cached
  const problem = (await searchParams).problem;
  const index = (await loadIndex()).filter((entry) => !entry.demo);
  const [latest, before] = index;
  const brief = latest ? await loadBrief(latest.runId) : null;
  const signals = brief?.ok ? brief.brief.signals.slice(0, 3) : [];
  const results = brief?.ok ? new Map(brief.brief.results.map((r) => [r.id, r])) : new Map();
  const store = hasStore();

  return (
    <>
      {typeof problem === "string" && (
        <p role="alert" className="rounded-lg border border-neg p-3 text-sm">{problem}</p>
      )}
      {!store && (
        <p role="status" className="rounded-lg border border-warn bg-warn-bg p-3 text-sm text-warn">
          <span className="font-medium">No Blob store is connected.</span> A brief is visible only in the run that built it, and
          week-over-week comparison is off. Connect a private Vercel Blob store to the project to keep a history.
        </p>
      )}

      <Section id="standing-panel" title={<span className="flex items-center gap-2">Where your runway stands {profile.sample && <SampleBadge />}</span>}>
        {latest ? (
          <>
            <h1 id="standing" className="text-sm font-medium text-muted">
              Your <Term name="runway" />, as of {f.date(latest.runDate)}
            </h1>
            <div className="mt-2">
              {before ? (
                <HeroRunway value={latest.runway} delta={latest.runway - before.runway} compared={`since the brief of ${f.date(before.runDate)}`} />
              ) : (
                <HeroRunway value={latest.runway} delta={latest.runway - latest.baselineRunway} compared="from your baseline" />
              )}
            </div>
            <p className="mt-3 text-muted">
              {!before && "There is no earlier brief to compare with. "}
              <BreakevenLine />
            </p>
            <p className="mt-2">
              <Link className="underline underline-offset-4" href={`/briefs/${latest.runId}`}>
                Read the brief of {f.date(latest.runDate)}
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1 id="standing" className="text-sm font-medium text-muted">
              Your baseline <Term name="runway" />
            </h1>
            <div className="mt-2">
              <HeroRunway value={baseline.runway} />
            </div>
            <p className="mt-3 text-muted">
              No data yet: no brief has been published, so this is the projection from your company numbers alone. <BreakevenLine />
            </p>
          </>
        )}
      </Section>

      {latest && (
        <Section id="latest-changes" title="Latest changes" aside="Effect on your runway is compared with your baseline.">
          {signals.length === 0 ? (
            <p className="text-sm text-muted">No change: nothing material in the latest brief.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {signals.map((signal) => {
                const result = results.get(signal.id);
                return (
                  <li key={signal.id}>
                    <Link className="underline-offset-4 hover:underline" href={`/briefs/${latest.runId}?open=${encodeURIComponent(signal.id)}#signal-${signal.id}`}>
                      <span className="font-medium">{signal.competitor}:</span> {signal.change}
                      {result && <span className="font-semibold"> · your runway {f.monthsSigned(result.runwayDelta)} from baseline</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      <Section id="run" title="Run a scan" aside="Next scheduled run: Monday 07:00 PT.">
        <div className="flex flex-col gap-2">
          <RunControls>
            <RunButtons primary={latest ? "live" : "sample"} />
          </RunControls>
        </div>
      </Section>

      <Section id="recent" title="Recent briefs">
        {index.length === 0 ? (
          <p className="text-sm text-muted">
            {store ? "No data yet: no brief has been published." : "No data yet: briefs are not kept without a Blob store."}{" "}
            <Link className="underline underline-offset-4" href="/briefs/sample">See a brief with sample data</Link>.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Runway</th><th className="py-1 font-medium">Changes</th></tr>
            </thead>
            <tbody>
              {index.slice(0, 5).map((entry) => (
                <tr key={entry.runId} className="border-t border-border">
                  <td className="py-1"><Link className="underline underline-offset-4" href={`/briefs/${entry.runId}`}>{f.date(entry.runDate)}</Link></td>
                  <td className="py-1">{f.months(entry.runway)}</td>
                  <td className="py-1">{entry.changes === 0 ? "no change" : entry.changes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </>
  );
}

function BreakevenLine() {
  if (baseline.breakevenMonth === null) return <>On your baseline you do not reach <Term name="breakeven" /> within 36 months.</>;
  if (!baseline.cashShort) return <>On your baseline you reach <Term name="breakeven" /> before cash runs out ({f.breakeven(baseline.breakevenMonth)}).</>;
  return (
    <>
      On your baseline you run out of cash before <Term name="breakeven" />, which would come {f.breakeven(baseline.breakevenMonth)}; you would need about {f.usd(baseline.cashShort)} more.
    </>
  );
}

function HomeSkeleton() {
  const bar = "animate-pulse rounded bg-border/60";
  return (
    <div aria-busy="true" aria-label="Loading your runway" className="flex flex-col gap-6">
      <div className={`${bar} h-4 w-48`} />
      <div className={`${bar} h-10 w-2/3`} />
      <div className={`${bar} h-5 w-full`} />
      <div className="flex gap-3"><div className={`${bar} h-10 w-48`} /><div className={`${bar} h-10 w-48`} /></div>
      <div className={`${bar} h-24`} />
    </div>
  );
}
