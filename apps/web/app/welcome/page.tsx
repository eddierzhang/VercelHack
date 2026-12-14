import type { Metadata } from "next";
import Link from "next/link";
import sampleBrief from "@/data/sample-brief.json";
import { headlineOf } from "@engine/brief";
import { briefSchema } from "@engine/schemas";
import { SampleBadge } from "../_components/ui/badges";
import { BuiltWithCards } from "../_components/ui/built-with";
import { HeroRunway } from "../_components/ui/hero";
import * as f from "@/lib/format";

export const metadata: Metadata = {
  title: "Runway Radar: what your competitors' moves do to your runway",
};

const STEPS = [
  { title: "It checks your competitors", text: "Every week an agent fetches each competitor's pricing page and news, and compares them with last week's copy." },
  { title: "It decides what matters", text: "A price cut, a launch or a funding round is kept. Rewording, layout and dates are set aside, with the reason shown." },
  { title: "It works out your runway", text: "Each change runs through a cause-and-effect chain on your own numbers. Every figure comes from the engine, never from the model." },
  { title: "You question the brief", text: "Hover any number to see where it comes from, drag an assumption to see the runway move, or ask a what-if in plain words." },
];

/** The public front door: what this is, one worked example from sample data, and how to try it. */
export default function WelcomePage() {
  const brief = briefSchema.parse(sampleBrief);
  const worst = headlineOf(brief).worst;
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-10">
      <section className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <p className="text-sm font-medium tracking-wide text-accent uppercase">Runway Radar</p>
          <h1 className="mt-2 text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
            Know what your competitors&apos; moves do to your runway
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            An agent watches your competitors every week. When one cuts a price, ships your feature or raises a round, it shows you,
            step by step, how many months of cash that costs you.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/runs/new?kind=sample" className="rounded-lg bg-foreground px-5 py-2.5 font-medium text-background">
              Run the live demo
            </Link>
            <Link href="/briefs/sample" className="rounded-lg border border-border bg-background px-5 py-2.5 font-medium">
              See a sample brief
            </Link>
            <Link href="/" className="rounded-lg border border-border bg-background px-5 py-2.5 font-medium">
              Open the app
            </Link>
          </div>
          <p className="mt-2 text-sm text-muted">
            The live demo is for a sample business: Notewell, a fictional AI note-taking startup, not your company. It runs the
            real agent on Notewell&apos;s numbers and takes about a minute. The sample brief opens straight away.
          </p>
        </div>

        {worst && (
          <Link
            href="/briefs/sample"
            aria-label="Open the sample brief"
            className="block rounded-2xl border border-border bg-background p-5 shadow-md transition-shadow hover:shadow-lg"
          >
            <p className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase">
              This week&apos;s brief <SampleBadge />
            </p>
            <div className="mt-3">
              <HeroRunway value={worst.result.runwayAfter} range={worst.result.runwayRange} delta={worst.result.runwayDelta} compared="from your baseline" />
            </div>
            <p className="mt-3 font-semibold">Your runway after {worst.signal.competitor}&apos;s price change</p>
            <ul className="mt-2 flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
              {brief.signals.map((signal) => {
                const result = brief.results.find((r) => r.id === signal.id);
                return (
                  <li key={signal.id} className="flex items-baseline justify-between gap-3">
                    <span>{signal.change}</span>
                    {result && <span className="font-semibold whitespace-nowrap text-neg">{f.monthsSigned(result.runwayDelta)}</span>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-sm text-accent underline underline-offset-4">Open the full brief</p>
          </Link>
        )}
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="text-xl font-bold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-border bg-background p-4 shadow-sm">
              <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-foreground text-sm font-bold text-background">
                {index + 1}
              </span>
              <h3 className="mt-2 font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="built-with">
        <h2 id="built-with" className="text-xl font-bold tracking-tight">Built with</h2>
        <p className="mt-1 mb-4 text-sm text-muted">What each piece does in this product.</p>
        <BuiltWithCards />
      </section>

      <section className="rounded-2xl border border-border bg-background p-6 text-center shadow-sm">
        <h2 className="text-xl font-bold tracking-tight">See it run</h2>
        <p className="mx-auto mt-1 max-w-xl text-sm text-muted">
          The demo is for a sample business: Notewell, a fictional AI note-taking startup. It watches a fictional competitor cut
          its price, and ends on a brief you can drag, hover and question.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link href="/runs/new?kind=sample" className="rounded-lg bg-foreground px-5 py-2.5 font-medium text-background">Run the live demo</Link>
          <Link href="/" className="rounded-lg border border-border px-5 py-2.5 font-medium">Open the app</Link>
        </div>
      </section>
    </main>
  );
}
