import { Suspense } from "react";
import { RunSkeleton, RunView } from "@/app/_components/run/run-view";
import { hasStore } from "@/lib/store";

export default function RunPage({ params }: PageProps<"/runs/[runId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <Suspense fallback={<RunSkeleton />}>
        <Run params={params} />
      </Suspense>
    </main>
  );
}

async function Run({ params }: Pick<PageProps<"/runs/[runId]">, "params">) {
  const { runId } = await params;
  // The id in the address is the run's session: it exists before the run has an id of its own.
  return <RunView key={runId} sessionId={decodeURIComponent(runId)} storeConnected={hasStore()} />;
}
