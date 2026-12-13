"use client";

import { useState } from "react";

export default function Home() {
  const [count, setCount] = useState(0);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 text-center font-sans">
      <h1 className="mb-2 text-4xl font-bold tracking-tight">Hello, world</h1>
      <p className="mb-6 text-zinc-500 dark:text-zinc-400">
        A simple page, deployed on Vercel.
      </p>
      <button
        onClick={() => setCount(count + 1)}
        className="cursor-pointer rounded-lg bg-foreground px-5 py-2.5 text-background"
      >
        Click me
      </button>
      <p className="mt-4 tabular-nums text-zinc-500 dark:text-zinc-400">
        Clicks: {count}
      </p>
    </main>
  );
}
