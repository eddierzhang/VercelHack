import { SampleBadge } from "../_components/ui/badges";
import { Section } from "../_components/ui/section";
import { StageForm } from "./form";
import { competitors } from "@/lib/workspace";

export default function SimulatePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Stage a competitor change</h1>
        <p className="mt-1 text-sm text-muted">
          For demonstrations: produce a change on demand instead of waiting for a real site to move. The run and its brief are
          labelled as sample data, the competitor is shown as “(simulated)”, and nothing is added to your weekly signals or predictions.
        </p>
      </div>
      <Section id="stage" title={<span className="flex items-center gap-2">The change to stage <SampleBadge /></span>}>
        <StageForm competitors={competitors.map((c) => ({ id: c.id, name: c.name, hasPricingPage: Boolean(c.pricingUrl) }))} />
      </Section>
    </main>
  );
}
