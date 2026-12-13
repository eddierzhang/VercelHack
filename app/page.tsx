"use client";

import { useEffect, useState } from "react";

const SAMPLE_PROMPT =
  "Cash $4.2M, MRR $120k growing 8%/mo, 2% churn, 62% margin, opex $384k/mo. " +
  "What is our runway, and what happens if a competitor's price cut slows our growth to 6.5%?";

const KEY_STORAGE = "runway-radar-access-key";

export default function Home() {
  const [prompt, setPrompt] = useState(SAMPLE_PROMPT);
  const [accessKey, setAccessKey] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      setAccessKey(localStorage.getItem(KEY_STORAGE) ?? "");
    } catch {}
  }, []);

  async function run(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setAnswer("");
    try {
      localStorage.setItem(KEY_STORAGE, accessKey);
    } catch {}

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessKey}`,
        },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) setError("That access key was not accepted.");
      else if (!res.ok) setError(data.error ?? `Request failed (${res.status}).`);
      else setAnswer(data.text);
    } catch {
      setError("Could not reach the agent. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const field =
    "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-12 font-sans">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Runway Radar</h1>
        <p className="mt-1 text-zinc-500 dark:text-zinc-400">
          Ask what a competitor&apos;s move does to your runway.
        </p>
      </header>

      <form onSubmit={run} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Question
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            required
            className={`${field} font-normal`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Access key
          <input
            type="password"
            value={accessKey}
            onChange={(e) => setAccessKey(e.target.value)}
            required
            autoComplete="off"
            className={`${field} font-normal`}
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="cursor-pointer self-start rounded-lg bg-foreground px-5 py-2.5 text-background disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "Running…" : "Run agent"}
        </button>
      </form>

      <section aria-live="polite">
        {loading && (
          <p className="text-zinc-500 dark:text-zinc-400">
            The agent is working. This can take up to a minute.
          </p>
        )}
        {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
        {answer && (
          <div className="whitespace-pre-wrap rounded-lg border border-zinc-300 p-4 leading-7 dark:border-zinc-700">
            {answer}
          </div>
        )}
      </section>
    </main>
  );
}
