import { Suspense } from "react";
import { BriefSkeleton } from "@/app/briefs/[runId]/page";
import { RunBrief } from "@/app/_components/run/run-brief";
import { chains } from "@/lib/workspace";

export default function RunBriefPage({ params }: PageProps<"/runs/[runId]/brief">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5">
      <Suspense fallback={<BriefSkeleton />}>
        <Loaded params={params} />
      </Suspense>
    </main>
  );
}

async function Loaded({ params }: Pick<PageProps<"/runs/[runId]/brief">, "params">) {
  const { runId } = await params;
  return <RunBrief key={runId} sessionId={decodeURIComponent(runId)} library={chains} />;
}
