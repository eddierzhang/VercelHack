"use client";

export default function BriefError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div role="alert" className="rounded-lg border border-neg p-4">
        <h1 className="text-lg font-semibold">This brief could not be loaded</h1>
        <p className="mt-1 text-sm">Something went wrong while fetching it. Your data has not changed.</p>
        <button type="button" className="mt-3 cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
