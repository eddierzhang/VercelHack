import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AssumedBadge, PublicBadge, SampleBadge } from "../_components/ui/badges";
import { Section } from "../_components/ui/section";
import { Term } from "../_components/ui/trace";
import { issueUrl } from "@/lib/config";
import { assumptionHelp } from "@/lib/assumption-help";
import * as f from "@/lib/format";
import { hasStore, loadAddedCompetitors } from "@/lib/store";
import { currentProfile } from "@/lib/profile";
import { autoAdd, chains, competitors } from "@/lib/workspace";

const wordy = (step: string) => step.replace(/\{([^{}:]+)(?::[^{}]*)?\}/g, (_, name: string) => `[${f.label(name).toLowerCase()}]`);

export default function WatchPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">What is being watched, and on what assumptions</h1>
        <p className="mt-1 text-sm text-muted">
          Read-only, except your company numbers. Changes to chains and the reviewed competitors go through a reviewed pull request:
          “Propose a change” opens a prefilled request.{" "}
          {autoAdd.enabled && "The one exception: each scan may add similar competitors on its own, listed separately below."}
        </p>
      </div>

      <Section id="competitors" title="Your competitors">
        {competitors.length === 0 && (
          <p className="text-sm text-muted">
            None are built in. The agent chooses your competitors from the description of your business; they are listed under the
            competitors it added, below. <a className="underline underline-offset-4" href="/start">Describe your business</a> to choose them again.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {competitors.map((c) => (
            <Card key={c.id} title={c.name} propose={issueUrl("droid:add-competitor", `Change competitor: ${c.name}`, `Competitor: ${c.name} (\`${c.id}\`)\n\nWhat should change (URLs watched, plans, or remove it):\n\n`)}>
              <dl className="flex flex-col gap-1.5">
                <Row label="Pricing page" badge={<PublicBadge />}>{c.pricingUrl ? <a className="break-all underline" href={c.pricingUrl} target="_blank" rel="noreferrer">{c.pricingUrl}</a> : "not watched"}</Row>
                <Row label="Changelog" badge={c.changelogUrl ? <PublicBadge /> : undefined}>{c.changelogUrl ? <a className="break-all underline" href={c.changelogUrl} target="_blank" rel="noreferrer">{c.changelogUrl}</a> : "not watched"}</Row>
                <Row label="News search" badge={<PublicBadge />}>{c.newsQuery ?? "not watched"}</Row>
                <Row label="Last successful fetch">no data yet: fetch times are not kept between runs</Row>
                <Row label="Last price per plan">
                  {c.lastPrices.length === 0 ? "no data yet" : (
                    <ul>
                      {c.lastPrices.map((p) => (
                        <li key={p.plan} className="flex items-center gap-2">{p.plan}: ${p.pricePerSeat} per seat{p.period ? ` a ${p.period}` : ""} {p.source === "public" ? <PublicBadge /> : <AssumedBadge />}</li>
                      ))}
                    </ul>
                  )}
                </Row>
              </dl>
            </Card>
          ))}
          <Card title="Add a competitor" propose={issueUrl("droid:add-competitor", "Add competitor: ", "Name:\nPricing page URL:\nChangelog URL (optional):\n")} proposeLabel="Propose a new competitor">
            <p className="text-muted">A new competitor is added by a pull request, so the URLs it watches get reviewed.</p>
          </Card>
        </div>
      </Section>

      <Section id="added" title="Added automatically by scans" aside="Not reviewed by anyone before being watched.">
        {autoAdd.enabled ? (
          <>
            <p className="mb-2 text-sm text-muted">
              After each live scan, the analyst may add up to {autoAdd.maxPerScan} companies that sell a product similar to yours
              ({autoAdd.maxTotal} in total). Each one&apos;s pricing page must load, show a price and mention your category
              ({autoAdd.keywords.join(", ")}). Their pages are compared from the scan after they are added.
            </p>
            <Suspense fallback={<div aria-busy="true" className="h-16 animate-pulse rounded bg-border/60" />}>
              <AddedCompetitors />
            </Suspense>
          </>
        ) : (
          <p className="text-sm text-muted">Switched off: scans do not add competitors on their own.</p>
        )}
      </Section>

      <Section id="chains" title="Your chains" aside="How a competitor's move is turned into an effect on your runway.">
        <div className="flex flex-col gap-3">
          {chains.map((chain) => (
            <Card key={chain.trigger} title={chain.name} propose={issueUrl("droid:add-chain", `Change chain: ${chain.name}`, `Chain: ${chain.name} (\`${chain.trigger}\`)\n\nWhat should change, and why:\n\n`)}>
              <p className="text-muted">Runs when: {chain.trigger.replaceAll("_", " ")}</p>
              <ol className="mt-1 list-decimal pl-5">
                {chain.steps.map((step, index) => <li key={index}>{wordy(step)}</li>)}
                <li>Net burn and runway are then projected month by month.</li>
              </ol>
              <ul className="mt-2 flex flex-col gap-1.5">
                {chain.assumptions.map((a) => (
                  <li key={a.name}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{f.label(a.name)}:</span> {f.assumptionValue(a.name, a.default)} <AssumedBadge />
                      {a.min !== undefined && a.max !== undefined && <span className="text-xs text-muted">range {f.assumptionValue(a.name, a.min)} to {f.assumptionValue(a.name, a.max)}</span>}
                    </span>
                    <span className="block">{assumptionHelp(chain.trigger, a.name)?.does}</span>
                    <span className="text-muted">Our starting guess: {a.why}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </Section>

      <Suspense fallback={<div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-border/60" />}>
        <Company />
      </Suspense>
    </main>
  );
}

async function AddedCompetitors() {
  await connection();
  if (!hasStore()) {
    return (
      <p role="status" className="rounded-lg border border-warn bg-warn-bg p-3 text-sm text-warn">
        No Blob store is connected, so additions are not kept: a competitor a scan adds is forgotten when that run ends.
      </p>
    );
  }
  const blocked = autoAdd.blocked.map((b) => b.toLowerCase());
  const added = (await loadAddedCompetitors()).filter((c) => !blocked.includes(c.name.toLowerCase()) && !blocked.some((b) => c.pricingUrl.toLowerCase().includes(b)));
  if (added.length === 0) return <p className="text-sm text-muted">No data yet: no scan has added a competitor.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {added.map((c) => (
        <Card
          key={c.id}
          title={c.name}
          proposeLabel="Propose removing it"
          propose={issueUrl("droid:add-competitor", `Remove and block competitor: ${c.name}`, `Add \`${c.name}\` to \`autoAdd.blocked\` in competitors.json so scans stop watching it.\n\nWhy it does not belong:\n\n`)}
        >
          <dl className="flex flex-col gap-1.5">
            <Row label="Added">{f.date(c.addedOn)}, automatically, without review</Row>
            <Row label="Why the analyst thinks it competes" badge={<AssumedBadge />}>{c.why}</Row>
            <Row label="Pricing page" badge={<PublicBadge />}><a className="break-all underline" href={c.pricingUrl} target="_blank" rel="noreferrer">{c.pricingUrl}</a></Row>
            {c.evidenceUrl && /^https:\/\//.test(c.evidenceUrl) && (
              <Row label="Evidence given" badge={<PublicBadge />}><a className="break-all underline" href={c.evidenceUrl} target="_blank" rel="noreferrer">{c.evidenceUrl}</a></Row>
            )}
          </dl>
        </Card>
      ))}
    </div>
  );
}

function Card({ title, propose, proposeLabel = "Propose a change", children }: { title: string; propose?: string; proposeLabel?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border p-3 text-sm">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        {propose && <a className="text-xs underline" href={propose} target="_blank" rel="noreferrer">{proposeLabel}</a>}
      </div>
      {children}
    </div>
  );
}

function Row({ label, badge, children }: { label: ReactNode; badge?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-xs text-muted">{label} {badge}</dt>
      <dd>{children}</dd>
    </div>
  );
}

async function Company() {
  const { profile, baseline } = await currentProfile();
  return (
    <Section id="company" title={<span className="flex items-center gap-2">Your company {profile.sample && <SampleBadge />}</span>}>
      <Card title={profile.name}>
        {profile.description && <p className="text-muted">{profile.description}</p>}
        <dl className="mt-1 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          <Row label="Monthly recurring revenue">{f.usd(profile.mrr)}</Row>
          <Row label="Monthly growth">{f.pct(profile.monthlyGrowth)}</Row>
          <Row label="Monthly churn">{f.pct(profile.monthlyChurn)}</Row>
          <Row label="Gross margin">{f.pct(profile.grossMargin)}</Row>
          <Row label="Inference, share of revenue">{f.pct(profile.inferenceShare)}</Row>
          <Row label={<Term name="net burn">Net burn</Term>}>{f.usd(profile.netBurn)} a month</Row>
          <Row label="Operating cost growth">{f.pct(profile.opexGrowth ?? 0)} a month</Row>
          <Row label="Cash">{f.usd(profile.cash)}</Row>
        </dl>
        <p className="mt-2">
          <a className="underline underline-offset-4" href="/company">Enter your own numbers</a>
        </p>
        <p className="mt-2 font-medium">
          These give a baseline <Term name="runway" /> of {f.months(baseline.runway)}; <Term name="breakeven" /> would come {f.breakeven(baseline.breakevenMonth)}.
        </p>
      </Card>
    </Section>
  );
}
