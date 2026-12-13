import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BriefView } from "@/app/_components/brief/brief-view";
import { isSignedIn } from "@/lib/auth";
import { loadBrief, SAMPLE_RUN_ID } from "@/lib/store";
import { chains } from "@/lib/workspace";

type Props = PageProps<"/briefs/[runId]">;

export default function BriefPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5">
      <Suspense fallback={<BriefSkeleton />}>
        <LoadedBrief {...props} />
      </Suspense>
    </main>
  );
}

async function LoadedBrief({ params }: Props) {
  const { runId } = await params;
  const loaded = await loadBrief(runId);
  if (loaded === null) notFound();
  if (!loaded.ok) return <BriefProblem problem={loaded.problem} />;
  return (
    <BriefView
      brief={loaded.brief}
      status="published"
      library={chains}
      canAsk={await isSignedIn()}
      downloadHref={`/briefs/${runId === SAMPLE_RUN_ID ? SAMPLE_RUN_ID : runId}/download`}
    />
  );
}

export function BriefProblem({ problem }: { problem: string }) {
  return (
    <div role="alert" className="rounded-lg border border-neg p-4">
      <h1 className="text-lg font-semibold">This brief cannot be shown</h1>
      <p className="mt-1 text-sm">
        It was saved in a shape this version of the app does not read, so no figures are shown rather than risk showing wrong ones.
      </p>
      <p className="mt-1 text-sm text-muted">Detail: {problem}</p>
    </div>
  );
}

// Shaped like the brief: headline and chart, the changes table, then the first chain.
export function BriefSkeleton() {
  const bar = "animate-pulse rounded bg-border/60";
  return (
    <div aria-busy="true" aria-label="Loading the brief" className="flex flex-col gap-5">
      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-2">
          <div className={`${bar} h-4 w-48`} />
          <div className={`${bar} h-16 w-full`} />
          <div className={`${bar} h-4 w-3/4`} />
        </div>
        <div className={`${bar} h-24`} />
      </div>
      <div className={`${bar} h-28`} />
      <div className={`${bar} h-24`} />
    </div>
  );
}
