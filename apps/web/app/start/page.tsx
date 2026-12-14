import type { Metadata } from "next";
import Link from "next/link";
import { profile as example } from "@/lib/workspace";
import { StartForm } from "./form";

export const metadata: Metadata = { title: "Tell us about your business · Runway Radar" };

/** Between the landing page and the demo: the demo runs on the visitor's own business, so it asks for it first. */
export default function StartPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <div>
        <p className="text-sm font-medium tracking-wide text-accent uppercase">Before the demo</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Tell us about your business</h1>
        <p className="mt-2 text-muted">
          The agent picks your real competitors from your description, checks their pricing pages and recent news, and works out what
          their moves do to your runway. Your details stay in this browser and are sent only to the agent that runs it.
        </p>
      </div>
      <StartForm example={example} />
      <p className="text-sm text-muted">
        Not ready to enter anything? <Link className="underline underline-offset-4" href="/briefs/sample">See a sample brief</Link> instead.
      </p>
    </main>
  );
}
