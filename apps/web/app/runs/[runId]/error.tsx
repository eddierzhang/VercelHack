"use client";

export default function RunError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <div role="alert" className="rounded-lg border border-neg p-4">
        <h1 className="text-lg font-semibold">This run could not be shown</h1>
        <p className="mt-1 text-sm">The run itself is unaffected and carries on. Reload to see where it is.</p>
        <button type="button" className="mt-3 cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
