import { Section } from "../_components/ui/section";
import { StageForm } from "./form";
import { competitors } from "@/lib/workspace";

export default function SimulatePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Stage a competitor change</h1>
        <p className="mt-1 text-sm text-muted">
          Produce a change on demand instead of waiting for a scan to find it. A made-up change is labelled as sample data and kept
          out of History; a change that really happened is recorded in History like any other run.
        </p>
      </div>
      <Section id="stage" title={<span className="flex items-center gap-2">The change to stage</span>}>
        <StageForm competitors={competitors.map((c) => ({ id: c.id, name: c.name, hasPricingPage: Boolean(c.pricingUrl) }))} />
      </Section>
    </main>
  );
}
