"use client";

import { useState } from "react";

const SAMPLE_PROMPT = "What time is it in Tokyo right now?";

export default function Home() {
  const [prompt, setPrompt] = useState(SAMPLE_PROMPT);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function run(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setAnswer("");
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Request failed (${res.status}).`);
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
        <h1 className="text-3xl font-bold tracking-tight">AI Gateway agent</h1>
        <p className="mt-1 text-zinc-500 dark:text-zinc-400">
          Ask a question and the agent answers, using its tools when needed.
        </p>
        <p className="mt-3">
          <a href="/brief.html" className="font-medium underline underline-offset-4">
            See the Runway Radar demo brief
          </a>
        </p>
      </header>

      <form onSubmit={run} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Question
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            required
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
