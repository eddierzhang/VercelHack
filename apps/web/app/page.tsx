import { Radar } from "./_components/radar";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-12 font-sans">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Runway Radar</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Finds what your competitors changed this week, works out what each change does to your
          runway, and writes a short brief once you approve it.
        </p>
        <a href="/droids" className="mt-3 inline-block text-sm underline underline-offset-4">
          Droid dashboard: how competitors and rules get added →
        </a>
      </header>
      <Radar />
    </main>
  );
}
