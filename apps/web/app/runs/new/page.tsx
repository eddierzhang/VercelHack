import { Suspense } from "react";
import { RunSkeleton } from "@/app/_components/run/run-view";
import { Starter } from "./starter";

/** Shown the moment a run is asked for, while the analyst's session is being created. */
export default function NewRunPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <Suspense fallback={<RunSkeleton />}>
        <Starter />
      </Suspense>
    </main>
  );
}
