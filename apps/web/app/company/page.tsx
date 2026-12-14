import { Suspense } from "react";
import { SampleBadge } from "../_components/ui/badges";
import { Section } from "../_components/ui/section";
import { Term } from "../_components/ui/trace";
import { CompanyForm } from "./form";
import { requireUser } from "@/lib/auth";
import * as f from "@/lib/format";
import { currentProfile } from "@/lib/profile";

export default function CompanyPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Your numbers</h1>
        <p className="mt-1 text-sm text-muted">
          Enter your own startup&apos;s figures. The runway shown across the site and your next run use them in place of the sample
          company. They are kept in this browser only, and briefs already published keep the numbers they were built with.
        </p>
      </div>
      <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-xl bg-border/60" />}>
        <Company />
      </Suspense>
    </main>
  );
}

async function Company() {
  await requireUser();
  const { profile, baseline, custom } = await currentProfile();
  return (
    <Section
      id="company-numbers"
      title={<span className="flex items-center gap-2">{custom ? profile.name : "Sample company"} {!custom && <SampleBadge />}</span>}
      aside={<>Baseline <Term name="runway" />: {f.months(baseline.runway)}</>}
    >
      <CompanyForm profile={profile} custom={custom} />
    </Section>
  );
}
