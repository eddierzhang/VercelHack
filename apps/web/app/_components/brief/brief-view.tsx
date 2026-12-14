"use client";

import { combinedOf } from "@engine/brief";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { Brief, Chain, ChainResult } from "@engine/schemas";
import { CashChart } from "../charts/cash-chart";
import { AssumedBadge, PublicBadge, SampleBadge, SpeculationBadge } from "../ui/badges";
import { HeroRunway } from "../ui/hero";
import { Section } from "../ui/section";
import { Term, Trace, type TraceRow } from "../ui/trace";
import { AssumptionSlider } from "./assumption-slider";
import { BriefChat } from "./chat";
import { ChainRow } from "./chain-row";
import { WhatIfBox } from "./what-if";
import { PageDiff } from "./diff";
import {
  changeWord,
  headline,
  isEdited,
  itemsOf,
  leastCash,
  parseOverrides,
  rerun,
  responseOptions,
  serializeOverrides,
  setOverride,
  type Overrides,
} from "@/lib/brief-model";
import { issueUrl, pageHref } from "@/lib/config";
import { assumptionHelp } from "@/lib/assumption-help";
import * as f from "@/lib/format";
import { parseWhatIf, serializeWhatIf, type WhatIf } from "@/lib/what-if";

type Props = {
  brief: Brief;
  /** A draft has been built but not published yet. */
  status: "published" | "draft";
  /** Where the self-contained HTML version can be downloaded, when there is one. */
  downloadHref?: string;
  /** The brief's own address, for "Copy link" when it is shown somewhere else (Home). */
  permalink?: string;
  /** Every chain in the watchlist, for what-if questions about chains this brief did not use. */
  library: Chain[];
  /** Whether the reader is signed in: what-if and chat use the team's analyst. */
  canAsk: boolean;
  /** The run's session, when the brief is being read from its run. */
  sessionId?: string;
};

export function BriefView({ brief, status, downloadHref, permalink, library, canAsk, sessionId }: Props) {
  const params = useSearchParams();
  const [overrides, setOverrides] = useState<Overrides>(() => parseOverrides(params.get("a"), brief.chains));
  const [open, setOpen] = useState<string | null>(() => params.get("open"));
  const [whatIf, setWhatIf] = useState<WhatIf | null>(() => parseWhatIf(params.get("w"), params.get("q"), library));
  const [copied, setCopied] = useState(false);

  // Keep the address bar in step with the view, so a copied link reproduces it.
  // Debounced: browsers limit how often the address can be rewritten.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const next = new URLSearchParams(window.location.search);
      const a = serializeOverrides(overrides);
      if (a) next.set("a", a);
      else next.delete("a");
      if (open) next.set("open", open);
      else next.delete("open");
      if (whatIf) next.set("w", serializeWhatIf(whatIf)), next.set("q", whatIf.question);
      else next.delete("w"), next.delete("q");
      const query = next.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }, 250);
    return () => clearTimeout(timer);
  }, [overrides, open, whatIf]);

  const results = useMemo(() => rerun(brief, overrides), [brief, overrides]);
  const items = useMemo(() => new Map(itemsOf(brief).map((item) => [item.id, item])), [brief]);
  const chainOf = (trigger: string) => brief.chains.find((c) => c.trigger === trigger);
  const worst = headline(brief, results);
  // With several changes the headline is all of them in one projection, so their effects compound.
  const combined = useMemo(
    () => combinedOf(brief, brief.signals.flatMap((s) => (results.has(s.id) ? [results.get(s.id)!] : []))),
    [brief, results],
  );
  const headlineRunway = combined?.runwayAfter ?? worst?.result.runwayAfter ?? brief.baselineRunway;
  const edited = isEdited(overrides);
  const sample = brief.meta.demo || brief.meta.sampleProfile;
  const valueOf = (trigger: string, name: string, fallback: number) => overrides[trigger]?.[name] ?? fallback;

  const runwayRows = (result: ChainResult): TraceRow[] => [
    { label: "Your baseline runway", value: f.months(result.runwayBefore) },
    { label: "Chain applied", value: result.chainName },
    ...result.assumptions.map((a) => ({
      label: f.label(a.name),
      value: f.assumptionValue(a.name, a.value),
      note: a.why,
      badge: <AssumedBadge />,
    })),
    { label: "Range", value: `${f.months(result.runwayRange[0])} to ${f.months(result.runwayRange[1])}`, note: "From moving each assumption, one at a time, to its low and high value." },
  ];

  const comparedWith = brief.previous ? "since last week" : "from your baseline";
  const headlineDelta = worst ? headlineRunway - (brief.previous?.runway ?? brief.baselineRunway) : 0;
  const combinedRows: TraceRow[] = combined
    ? [
        { label: "Your baseline runway", value: f.months(combined.runwayBefore) },
        ...brief.signals.flatMap((s) => {
          const r = results.get(s.id);
          return r ? [{ label: `${s.competitor}'s ${changeWord(s.type)} on its own`, value: f.monthsChange(r.runwayDelta) }] : [];
        }),
        {
          label: "All of them together",
          value: f.monthsChange(combined.runwayDelta),
          note: "Worked out in one projection, not by adding the lines above: each change acts on revenue the others have already reduced, so the effects compound.",
        },
      ]
    : [];
  const editedIssue = issueUrl(
    "droid:add-chain",
    "Change chain assumptions",
    `Proposed from the brief of ${brief.meta.runDate}.\n\n` +
      Object.entries(overrides)
        .flatMap(([trigger, values]) =>
          Object.entries(values).map(([name, value]) => {
            const was = chainOf(trigger)?.assumptions.find((a) => a.name === name)?.default;
            return `- \`${trigger}.${name}\`: ${was} → ${value}`;
          }),
        )
        .join("\n") +
      "\n\nWhy: ",
  );

  return (
    <article className="flex flex-col gap-5">
      {status === "draft" && (
        <p role="status" className="rounded border border-warn bg-warn-bg px-3 py-1.5 text-sm font-medium text-warn">
          Draft: not published yet. Until the run publishes it, it is visible only from the run that built it.
        </p>
      )}
      {edited && (
        <div role="status" className="no-print sticky top-14 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-warn bg-warn-bg px-3 py-1.5 text-sm text-warn">
          <span className="font-medium">You are viewing edited assumptions.</span>
          <span>The figures below are yours, not the published brief&apos;s.</span>
          <button type="button" className="cursor-pointer font-medium underline" onClick={() => setOverrides({})}>
            Reset to published
          </button>
          <a className="underline" href={editedIssue} target="_blank" rel="noreferrer">
            Propose this change
          </a>
        </div>
      )}

      {/* 1. Headline */}
      <header className="panel grid items-start gap-x-8 gap-y-4 rounded-xl border border-border bg-background px-5 py-4 shadow-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase">
            Weekly brief · {f.date(brief.meta.runDate)}
            {sample && <SampleBadge />}
          </p>
          <div className="mt-3">
            {worst ? (
              <HeroRunway
                value={headlineRunway}
                range={combined ? undefined : worst.result.runwayRange}
                delta={headlineDelta}
                compared={comparedWith}
                testId="headline-runway"
                wrap={(figure) => (
                  <Trace title="How this runway figure was worked out" rows={combined ? combinedRows : runwayRows(worst.result)}>
                    {figure}
                  </Trace>
                )}
              />
            ) : (
              <HeroRunway value={brief.baselineRunway} delta={0} compared="this week" testId="headline-runway" />
            )}
          </div>
          {worst ? (
            <h1 className="mt-3 text-lg leading-snug font-semibold" data-testid="headline">
              {combined ? (
                <>Your <Term name="runway" /> after this week&apos;s {combined.count} changes together</>
              ) : (
                <>Your <Term name="runway" /> after {worst.signal.competitor}&apos;s {changeWord(worst.signal.type)}</>
              )}
            </h1>
          ) : (
            <h1 className="mt-3 text-lg leading-snug font-semibold" data-testid="headline">
              No material changes this week. Your <Term name="runway" /> is unchanged.
            </h1>
          )}
          <p className="mt-1 text-sm text-muted">
            {breakevenSentence(combined ?? worst?.result ?? brief.baseline)} Your baseline runway is {f.months(brief.baselineRunway)}
            {brief.previous ? `; last week's brief said ${f.months(brief.previous.runway)}` : ""}.
          </p>
          <div className="no-print mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <button
              type="button"
              className="cursor-pointer underline underline-offset-4"
              onClick={async () => {
                // Write the address first: the debounce may not have fired yet.
                const next = new URLSearchParams(window.location.search);
                const a = serializeOverrides(overrides);
                if (a) next.set("a", a);
                else next.delete("a");
                const url = `${window.location.origin}${permalink ?? window.location.pathname}${next.size ? `?${next}` : ""}`;
                await navigator.clipboard.writeText(url).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 2500);
              }}
            >
              Copy link
            </button>
            {downloadHref && (
              <a className="underline underline-offset-4" href={downloadHref} download>
                Download
              </a>
            )}
            <button type="button" className="cursor-pointer underline underline-offset-4" onClick={() => window.print()}>
              Print
            </button>
            <span role="status" aria-live="polite" className="text-muted">
              {copied ? (edited ? "Link copied, with your edited assumptions." : "Link copied.") : ""}
            </span>
          </div>
        </div>
        <CashChart
          baseline={brief.baseline.cash}
          current={worst?.result.cash ?? brief.baseline.cash}
          baselineRunway={brief.baselineRunway}
          currentRunway={worst?.result.runwayAfter ?? brief.baselineRunway}
        />
      </header>

      {/* 2. What changed */}
      <Section id="changes" title="What changed" aside="Effect on your runway is compared with your baseline.">
        {brief.signals.length === 0 ? (
          <p className="text-sm text-muted">No change: every page that was checked reads the same as last week, or differs only in wording.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">Competitor</th>
                <th className="py-1 pr-3 font-medium">Change</th>
                <th className="py-1 pr-3 font-medium max-sm:hidden">Date</th>
                <th className="py-1 pr-3 font-medium max-sm:hidden">Source</th>
                <th className="py-1 text-right font-medium">Your runway</th>
              </tr>
            </thead>
            <tbody>
              {brief.signals.map((signal) => {
                const result = results.get(signal.id);
                const isOpen = open === signal.id;
                return (
                  <SignalRows key={signal.id} isOpen={isOpen}>
                    <tr id={`signal-${signal.id}`} className="border-t border-border align-top">
                      <td className="py-1.5 pr-3 font-medium">{signal.competitor}</td>
                      <td className="py-1.5 pr-3">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={`signal-${signal.id}-detail`}
                          className="cursor-pointer text-left"
                          onClick={() => setOpen(isOpen ? null : signal.id)}
                        >
                          <span aria-hidden className="no-print mr-1 inline-block w-3 text-muted">{isOpen ? "▾" : "▸"}</span>
                          {signal.change}
                          <span className="sr-only">{isOpen ? " (hide the page text)" : " (show the page text)"}</span>
                        </button>
                      </td>
                      <td className="py-1.5 pr-3 whitespace-nowrap max-sm:hidden">{f.date(signal.date)}</td>
                      <td className="py-1.5 pr-3 max-sm:hidden"><PublicBadge /></td>
                      <td className={`py-1.5 text-right font-semibold whitespace-nowrap ${result && result.runwayDelta < 0 ? "text-neg" : ""}`}>
                        {result ? (
                          <Trace title="Effect on your runway" rows={runwayRows(result)}>
                            {f.monthsSigned(result.runwayDelta)}
                          </Trace>
                        ) : (
                          "no chain run"
                        )}
                      </td>
                    </tr>
                    <tr id={`signal-${signal.id}-detail`} className={isOpen ? "print-open" : "print-open hidden"}>
                      <td colSpan={5} className="pb-3">
                        {signal.page ? (
                          <>
                            <p className="mb-1 text-xs text-muted">
                              From their {signal.page.kind} page
                              {signal.page.previousDate ? `, compared with the copy saved on ${f.date(signal.page.previousDate)}` : ", compared with the earlier saved copy"}.
                              Removed text is struck through; added text is underlined.
                            </p>
                            <PageDiff segments={signal.page.diff} />
                          </>
                        ) : (
                          <p className="text-sm text-muted">The before and after text was not kept for this change.</p>
                        )}
                        <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
                          <a className="underline" href={pageHref(signal.sourceUrl)} target="_blank" rel="noreferrer">
                            {brief.meta.demo ? "This week's saved page" : "Live page"}
                          </a>
                          {brief.meta.demo && (
                            <a className="underline" href="/demo/previous.txt" target="_blank" rel="noreferrer">
                              Last week&apos;s saved page
                            </a>
                          )}
                        </p>
                      </td>
                    </tr>
                  </SignalRows>
                );
              })}
            </tbody>
          </table>
        )}
        {brief.dismissed.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-muted">
              {brief.dismissed.length} {brief.dismissed.length === 1 ? "difference" : "differences"} looked at and set aside
            </summary>
            <ul className="mt-1 list-disc pl-5">
              {brief.dismissed.map((d, index) => (
                <li key={index}>
                  <span className="font-medium">{d.competitor}</span>, {d.page} page: {d.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      {/* 3. Chains */}
      {brief.signals.length > 0 && (
        <Section id="chains" title="What it does to your runway" aside="Hover or focus a step to see what it rests on.">
          <div className="flex flex-col gap-3">
            {brief.signals.map((signal, index) => {
              const result = results.get(signal.id);
              const chain = chainOf(signal.trigger);
              const item = items.get(signal.id);
              if (!result || !chain || !item) return null;
              return (
                <div key={signal.id} data-testid={index === 0 ? "first-chain" : undefined}>
                  <h3 className="mb-1 text-sm font-medium">
                    {signal.competitor}: {result.chainName}
                  </h3>
                  <ChainRow brief={brief} chain={chain} item={item} result={result} />
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {/* 4. What you could do */}
      {brief.signals.map((signal) => {
        const item = items.get(signal.id);
        const chain = chainOf(signal.trigger);
        const responses = item ? responseOptions(brief, item, overrides) : null;
        if (!item || !chain || !responses) return null;
        const least = leastCash(responses.options);
        const sliders = chain.assumptions.filter((a) => !a.decision && a.min !== undefined);
        return (
          <Section
            key={signal.id}
            id={`options-${signal.id}`}
            title={`What you could do about ${signal.competitor}'s ${changeWord(signal.type)}`}
            aside="Three responses, side by side. This is not a recommendation."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm" data-testid="options-table">
                <thead>
                  <tr>
                    <td />
                    {responses.options.map((o) => (
                      <th key={o.key} scope="col" className="px-2 py-1 align-bottom font-semibold">
                        {o.title}
                        {least === o.key && (
                          <span className="mt-0.5 block text-xs font-medium text-pos">✓ least cash needed under these assumptions</span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <OptionRow label="Monthly growth, net of churn" values={responses.options.map((o) => f.rateChange(o.result.growthBefore, o.result.growthAfter))} />
                  <OptionRow
                    label={<>Runway</>}
                    values={responses.options.map((o) => (
                      <Trace key={o.key} title={`${o.title}: runway`} rows={runwayRows(o.result)}>
                        <span data-testid={`option-runway-${o.key}`}>{f.monthsRange(o.result.runwayAfter, o.result.runwayRange)}</span>
                      </Trace>
                    ))}
                  />
                  <OptionRow label={<Term name="breakeven">Breakeven</Term>} values={responses.options.map((o) => f.breakeven(o.result.breakevenMonth))} />
                  <OptionRow
                    label="Cash short of breakeven"
                    values={responses.options.map((o) => (o.result.cashShort === null ? "no data: breakeven is beyond 36 months" : o.result.cashShort === 0 ? "none" : f.usd(o.result.cashShort)))}
                  />
                </tbody>
              </table>
            </div>
            {least === null && (
              <p className="mt-1 text-xs text-muted">
                No column is marked: under these assumptions the options either tie or none reaches breakeven within 36 months.
              </p>
            )}
            {sliders.length > 0 && (
              <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {sliders.map((a) => (
                  <AssumptionSlider
                    key={a.name}
                    idPrefix={`options-${signal.id}`}
                    assumption={a}
                    value={valueOf(chain.trigger, a.name, a.default)}
                    onChange={(value) => setOverrides((current) => setOverride(current, chain, a.name, value))}
                  />
                ))}
              </div>
            )}
          </Section>
        );
      })}

      {/* 5. Likely next moves */}
      <Section id="predictions" title="Likely next moves" aside="Sorted by effect on your runway if it happens. Compared with your baseline.">
        {brief.predictions.length === 0 ? (
          <p className="text-sm text-muted">No predictions this week: the public evidence was too thin to guess from.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {[...brief.predictions]
              .sort((a, b) => (results.get(a.id)?.runwayDelta ?? 0) - (results.get(b.id)?.runwayDelta ?? 0))
              .map((p) => {
                const result = results.get(p.id);
                const chain = chainOf(p.trigger);
                const item = items.get(p.id);
                return (
                  <li key={p.id} id={`prediction-${p.id}`} className="rounded-lg border border-border p-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <SpeculationBadge />
                      <span className="font-medium">{p.competitor}:</span> {p.prediction}
                    </p>
                    <p className="mt-1">
                      <span className="font-medium">Confidence: {p.confidence}.</span> {p.confidenceWhy}
                    </p>
                    <p className="mt-1 text-muted">
                      Evidence:{" "}
                      {p.evidence.map((e, index) => (
                        <span key={index}>
                          {index > 0 && " · "}
                          <a className="underline" href={pageHref(e.url)} target="_blank" rel="noreferrer">{e.text}</a>
                        </span>
                      ))}
                    </p>
                    <p className="mt-1 text-muted">What would change this: {p.whatWouldChangeMind}</p>
                    {result && chain && item && (
                      <div className="mt-2">
                        <p className="mb-1 font-medium">
                          If it happens: runway{" "}
                          <Trace title="If this prediction happens" rows={runwayRows(result)}>
                            {f.monthsRange(result.runwayAfter, result.runwayRange)}
                          </Trace>{" "}
                          ({f.monthsChange(result.runwayDelta)} from your baseline)
                        </p>
                        <ChainRow brief={brief} chain={chain} item={item} result={result} />
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        )}
        <h3 className="mt-4 mb-1 text-sm font-medium">How past predictions turned out</h3>
        {brief.scorecard.length === 0 ? (
          <p className="text-sm text-muted">No data yet: no earlier predictions have been saved.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr><th className="py-1 font-medium">Made on</th><th className="py-1 font-medium">Competitor</th><th className="py-1 font-medium">Prediction</th><th className="py-1 font-medium">Outcome</th></tr>
            </thead>
            <tbody>
              {brief.scorecard.map((s, index) => (
                <tr key={index} className="border-t border-border">
                  <td className="py-1 pr-3 whitespace-nowrap">{f.date(s.madeOn)}</td>
                  <td className="py-1 pr-3">{s.competitor}</td>
                  <td className="py-1 pr-3">{s.prediction}</td>
                  <td className="py-1">{s.status === "open" ? "still open" : s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {/* 6. Assumptions used */}
      <Section id="assumptions" title="Assumptions used" aside="Starting points to argue with, not research.">
        {brief.chains.length === 0 ? (
          <p className="text-sm text-muted">No chain ran this week, so no assumptions were used.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {brief.chains.map((chain) => (
              <div key={chain.trigger}>
                <h3 className="mb-1 text-sm font-medium">{chain.name}</h3>
                <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  {chain.assumptions.map((a) => {
                    const value = valueOf(chain.trigger, a.name, a.default);
                    return (
                      <li key={a.name} id={`assumption-${chain.trigger}-${a.name}`} className="text-sm">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{f.label(a.name)}:</span> {f.assumptionValue(a.name, value)}
                          <AssumedBadge />
                          {a.min !== undefined && a.max !== undefined && (
                            <span className="text-xs text-muted">
                              range {f.assumptionValue(a.name, a.min)} to {f.assumptionValue(a.name, a.max)}
                            </span>
                          )}
                        </p>
                        <AssumptionHelpText trigger={chain.trigger} name={a.name} why={a.why} />
                        <div className="mt-1">
                          <AssumptionSlider
                            idPrefix={`assumptions-${chain.trigger}`}
                            assumption={a}
                            value={value}
                            onChange={(next) => setOverrides((current) => setOverride(current, chain, a.name, next))}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* 7. Question */}
      <Section id="question" title="Question for your team">
        <p className="rounded-lg border-l-4 border-accent bg-card px-3 py-2">{brief.question}</p>
      </Section>

      {/* 8. Not checked */}
      <Section id="not-checked" title="Not checked this week">
        {brief.notChecked.length === 0 ? (
          <p className="text-sm text-muted">Every page on your watchlist was fetched.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {brief.notChecked.map((n, index) => (
              <li key={index}>
                <span className="font-medium">{n.competitor}</span>, {n.page} page: not checked ({n.error})
              </li>
            ))}
          </ul>
        )}
      </Section>

      <WhatIfBox brief={brief} library={library} value={whatIf} onChange={setWhatIf} canAsk={canAsk} />
      <BriefChat brief={brief} sessionId={sessionId} canAsk={canAsk} />

      <footer className="border-t border-border pt-3 text-xs text-muted">
        Runway is a month-by-month cash projection from your company numbers. Each chain changes one or two inputs and reruns it.
        Competitor facts come only from public pages. Predictions are speculation, not statements about what any company is building.
      </footer>
    </article>
  );
}

function SignalRows({ children }: { isOpen: boolean; children: ReactNode }) {
  return <>{children}</>;
}

function OptionRow({ label, values }: { label: ReactNode; values: ReactNode[] }) {
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-1.5 pr-3 text-left font-medium text-muted">{label}</th>
      {values.map((value, index) => (
        <td key={index} className="px-2 py-1.5">{value}</td>
      ))}
    </tr>
  );
}

function breakevenSentence(view: { breakevenMonth: number | null; cashShort: number | null }): ReactNode {
  if (view.breakevenMonth === null) {
    return <>You do not reach <Term name="breakeven" /> within 36 months on this projection.</>;
  }
  if (!view.cashShort) {
    return <>You reach <Term name="breakeven" /> before cash runs out ({f.breakeven(view.breakevenMonth)}).</>;
  }
  return (
    <>
      You run out of cash before <Term name="breakeven" />: it would come {f.breakeven(view.breakevenMonth)}, and you would need about{" "}
      {f.usd(view.cashShort)} more to get there.
    </>
  );
}

/** What an assumption stands for and which way to drag it, in plain words. */
function AssumptionHelpText({ trigger, name, why }: { trigger: string; name: string; why: string }) {
  const help = assumptionHelp(trigger, name);
  if (!help) return <p className="text-muted">{why}</p>;
  return (
    <div className="mt-0.5 text-muted" data-testid="assumption-help">
      <p className="text-foreground/90">{help.does}</p>
      <p className="mt-0.5 text-xs">Our starting guess: {why}</p>
      <p className="mt-0.5 text-xs">
        <span className="font-medium">Drag left:</span> {help.left}. <span className="font-medium">Drag right:</span> {help.right}.
      </p>
    </div>
  );
}
