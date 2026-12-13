import { Suspense } from "react";
import { connection } from "next/server";

import { DroidLauncher } from "./_launcher";

export const metadata = { title: "Droid dashboard · Runway Radar" };

const REPO = process.env.GITHUB_REPO ?? "eddierzhang/VercelHack";

const PIPELINE = [
  { title: "Board task", body: "Someone asks to add a competitor or a chain rule." },
  { title: "Agent claims it", body: "The eve agent claims the task from the Board queue." },
  { title: "Vercel Sandbox", body: "A fresh clone of the repo in its own microVM." },
  { title: "Factory Droid", body: "Edits competitors.json or chains.json." },
  { title: "Checks", body: "typecheck and check:chains run on the change." },
  { title: "Pull request", body: "Opened with the checks attached; a person merges." },
];

export default function DroidsPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-12 font-sans">
      <header className="flex flex-col gap-2">
        <a href="/" className="text-sm text-zinc-500 underline underline-offset-4">
          ← Runway Radar
        </a>
        <h1 className="text-3xl font-bold tracking-tight">Droid dashboard</h1>
        <p className="max-w-3xl text-zinc-600 dark:text-zinc-400">
          Changes to what Runway Radar watches are made by Factory Droids. Each one runs in a Vercel
          Sandbox, its change is checked, and it lands as a pull request a person reviews.
        </p>
      </header>

      <section aria-label="How a Droid task flows" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE.map((step, i) => (
          <div key={step.title} className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
            <div className="text-xs font-semibold text-zinc-500">{i + 1}</div>
            <div className="font-medium">{step.title}</div>
            <div className="mt-1 text-zinc-600 dark:text-zinc-400">{step.body}</div>
          </div>
        ))}
      </section>

      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Launcher />
      </Suspense>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Droid pull requests</h2>
        <Suspense fallback={<p className="text-zinc-500">Loading pull requests…</p>}>
          <DroidPrs />
        </Suspense>
      </section>
    </main>
  );
}

async function Launcher() {
  await connection();
  return <DroidLauncher enabled={process.env.DROID_FROM_WEB === "on"} />;
}

type Pr = {
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  draft: boolean;
  merged_at: string | null;
  created_at: string;
  body: string | null;
  head: { ref: string };
};

async function DroidPrs() {
  await connection();
  let prs: Pr[] = [];
  let error = "";
  try {
    const headers: Record<string, string> = { accept: "application/vnd.github+json" };
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/repos/${REPO}/pulls?state=all&per_page=100`, { headers });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    prs = ((await res.json()) as Pr[]).filter((pr) => pr.head.ref.startsWith("droid/"));
  } catch (err) {
    error = err instanceof Error ? err.message : "unknown error";
  }
  if (error) return <p className="text-red-600 dark:text-red-400">Could not load pull requests: {error}</p>;

  const status = (pr: Pr) => (pr.merged_at ? "merged" : pr.state === "closed" ? "closed" : pr.draft ? "draft" : "open");
  const checks = (pr: Pr) =>
    pr.body?.includes("**Checks** (passed") ? "passed" : pr.body?.includes("**Checks** (FAILED") ? "failed" : "—";
  const source = (pr: Pr) =>
    pr.head.ref.startsWith("droid/issue-") ? "GitHub issue" : (pr.body?.match(/for (Board task [^\s.]+|the Droid dashboard)/)?.[1] ?? "—");
  const droid = (pr: Pr) => pr.head.ref.match(/^droid\/(add-competitor|add-chain)/)?.[1] ?? "droid";

  const merged = prs.filter((pr) => pr.merged_at).length;
  const open = prs.filter((pr) => pr.state === "open").length;
  const withChecks = prs.filter((pr) => checks(pr) !== "—");
  const passed = withChecks.filter((pr) => checks(pr) === "passed").length;

  const stats = [
    { label: "Droid PRs", value: String(prs.length) },
    { label: "Merged", value: String(merged) },
    { label: "Open", value: String(open) },
    { label: "Checks passed", value: withChecks.length ? `${passed} of ${withChecks.length}` : "—" },
  ];
  const badge: Record<string, string> = {
    merged: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200",
    open: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
    draft: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    closed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">{s.label}</div>
            <div className="text-2xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>
      {prs.length === 0 ? (
        <p className="text-zinc-500">
          No Droid pull requests yet. Start one above, or post a request in the Board&apos;s{" "}
          <code className="font-mono">radar-requests</code> channel.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="py-2 pr-3 font-medium">Pull request</th>
                <th className="py-2 pr-3 font-medium">Droid</th>
                <th className="py-2 pr-3 font-medium">From</th>
                <th className="py-2 pr-3 font-medium">Checks</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Opened</th>
              </tr>
            </thead>
            <tbody>
              {prs.map((pr) => (
                <tr key={pr.number} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 pr-3">
                    <a href={pr.html_url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                      #{pr.number} {pr.title}
                    </a>
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">{droid(pr)}</td>
                  <td className="py-2 pr-3">{source(pr)}</td>
                  <td className={`py-2 pr-3 ${checks(pr) === "failed" ? "text-red-600 dark:text-red-400" : ""}`}>{checks(pr)}</td>
                  <td className="py-2 pr-3">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge[status(pr)]}`}>{status(pr)}</span>
                  </td>
                  <td className="py-2 tabular-nums text-zinc-500">{pr.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
