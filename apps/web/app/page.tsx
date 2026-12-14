import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { RunControls } from "./_components/active-run";
import { BriefView } from "./_components/brief/brief-view";
import { LocalLatest } from "./_components/home/local-latest";
import { RunButtons } from "./_components/run-buttons";
import { SampleBadge } from "./_components/ui/badges";
import { HeroRunway } from "./_components/ui/hero";
import { Section } from "./_components/ui/section";
import { Term } from "./_components/ui/trace";
import { BriefProblem } from "./briefs/[runId]/page";
import * as f from "@/lib/format";
import { estimatedLifetime, STRENGTHS, type Strength } from "@engine/pressure";
import { hasStore, loadAddedCompetitors, loadBrief, loadIndex, loadLatestScan } from "@/lib/store";
import { currentProfile } from "@/lib/profile";
import { chains } from "@/lib/workspace";

// Home is the latest intel: the newest brief in full, with a way to start a new run above it.
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5">
      <Suspense fallback={<HomeSkeleton />}>
        <HomeBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function HomeBody({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection(); // the latest run is never cached
  const problem = (await searchParams).problem;
  const store = hasStore();
  const [index, scan, { profile, baseline }, watched] = await Promise.all([loadIndex(), loadLatestScan(), currentProfile(), loadAddedCompetitors()]);
  // How long the company lasts given how strong the agent judged each competitor to be.
  const rated = watched.filter((c): c is typeof c & { strength: Strength } => STRENGTHS.includes(c.strength as Strength));
  const lifetime = rated.length > 0 ? estimatedLifetime(profile, rated.map((c) => c.strength)) : null;
  // The newest brief of your own; a sample-data brief only when there is nothing else.
  const latest = index.find((entry) => !entry.demo) ?? index[0];
  const loaded = latest ? await loadBrief(latest.runId) : null;
  const now = new Date();
  const briefWhen = latest ? f.runMoment(latest.runId) : null;
  const scanWhen = scan ? new Date(scan.at) : null;
  // A later scan that found nothing publishes no brief; say so rather than let the brief look current.
  const quietScan = scan && scanWhen && latest && scan.runId > latest.runId ? { scan, when: scanWhen } : null;
  const lastWhen = quietScan?.when ?? briefWhen ?? scanWhen;

  const empty = (
    <Section id="standing-panel" title={<span className="flex items-center gap-2">Where your runway stands {profile.sample && <SampleBadge />}</span>}>
      <h1 id="standing" className="text-sm font-medium text-muted">
        Your baseline <Term name="runway" />
      </h1>
      <div className="mt-2">
        <HeroRunway value={baseline.runway} />
      </div>
      <p className="mt-3 text-muted">
        No data yet: no run has produced a brief, so this is the projection from <Link className="underline underline-offset-4" href="/company">your company numbers</Link> alone. <BreakevenLine baseline={baseline} />
      </p>
      <p className="mt-2 text-sm">
        <Link className="underline underline-offset-4" href="/briefs/sample">See what a brief looks like, with sample data</Link>
      </p>
    </Section>
  );

  return (
    <>
      {typeof problem === "string" && (
        <p role="alert" className="rounded-lg border border-neg bg-background p-3 text-sm">{problem}</p>
      )}

      <RunBar>
        {lastWhen ? (
          <p data-testid="last-run">
            <span className="font-semibold">Last run: {f.dateTime(lastWhen)}</span>{" "}
            <span className="text-muted">({f.ago(lastWhen, now)}{latest?.demo && !quietScan ? ", sample data" : ""})</span>
          </p>
        ) : (
          <p className="font-semibold">{store ? "No run yet" : "Latest intel"}</p>
        )}
        <p className="text-xs text-muted">
          Next scheduled run: Monday 07:00 PT.{" "}
          {store && <Link className="underline" href="/briefs">All previous runs</Link>}
        </p>
      </RunBar>

      {lifetime && (
        <Section id="lifetime-panel" title="Estimated lifetime against your competitors">
          <div data-testid="estimated-lifetime">
            <HeroRunway value={lifetime.runway} delta={lifetime.delta} compared="from your baseline" />
          </div>
          <p className="mt-3 text-sm text-muted">
            An estimate, not a forecast. Your baseline runway is {f.months(lifetime.baseline)} from your numbers alone; this figure assumes your
            competitors take {Math.round(lifetime.drag * 1000) / 10} points off your monthly growth between them, by how strong each one is.
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {rated.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{c.name}</span>: {c.strength} strength{c.strengthWhy ? `. ${c.strengthWhy}` : ""}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!store && (
        <p role="status" className="rounded-lg border border-warn bg-warn-bg p-3 text-sm text-warn">
          <span className="font-medium">No Blob store is connected.</span> Runs are not kept, so this page can only show the last run
          finished in this browser, and week-over-week comparison is off. Connect a private Vercel Blob store to keep every run.
        </p>
      )}

      {quietScan && (
        <p role="status" className="rounded-lg border border-border bg-background p-3 text-sm">
          <span className="font-medium">
            The last run found no material changes; your runway is unchanged at {f.months(quietScan.scan.baselineRunway)}.
          </span>{" "}
          The brief below is from the last run that did find changes, on {briefWhen ? f.dateTime(briefWhen) : f.date(latest!.runDate)}.
        </p>
      )}

      {latest && loaded ? (
        loaded.ok ? (
          <BriefView brief={loaded.brief} status="published" permalink={`/briefs/${latest.runId}`} downloadHref={`/briefs/${latest.runId}/download`} library={chains} canAsk />
        ) : (
          <BriefProblem problem={loaded.problem} />
        )
      ) : store ? (
        <>
          {scan && scanWhen && (
            <p role="status" className="rounded-lg border border-border bg-background p-3 text-sm font-medium">
              The last run found no material changes; your runway is unchanged at {f.months(scan.baselineRunway)}.
            </p>
          )}
          {empty}
        </>
      ) : (
        <LocalLatest library={chains} empty={empty} />
      )}
    </>
  );
}

/** At the top of Home: when the last run was, and the buttons that start a new one. */
function RunBar({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Runs" className="no-print flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-border bg-background px-4 py-3 shadow-sm">
      <div className="flex flex-col gap-0.5">{children}</div>
      <div className="flex flex-col gap-2">
        <RunControls>
          <RunButtons />
        </RunControls>
      </div>
    </section>
  );
}

function BreakevenLine({ baseline }: { baseline: Awaited<ReturnType<typeof currentProfile>>["baseline"] }) {
  if (baseline.breakevenMonth === null) return <>On your baseline you do not reach <Term name="breakeven" /> within 36 months.</>;
  if (!baseline.cashShort) return <>On your baseline you reach <Term name="breakeven" /> before cash runs out ({f.breakeven(baseline.breakevenMonth)}).</>;
  return (
    <>
      On your baseline you run out of cash before <Term name="breakeven" />, which would come {f.breakeven(baseline.breakevenMonth)}; you would need about {f.usd(baseline.cashShort)} more.
    </>
  );
}

// Shaped like Home: the run bar, then the brief's headline and first panels.
function HomeSkeleton() {
  const bar = "animate-pulse rounded bg-border/60";
  return (
    <div aria-busy="true" aria-label="Loading your latest run" className="flex flex-col gap-5">
      <div className={`${bar} h-16`} />
      <div className={`${bar} h-64`} />
      <div className={`${bar} h-28`} />
      <div className={`${bar} h-24`} />
    </div>
  );
}
