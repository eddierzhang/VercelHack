"use client";

import { useRouter } from "next/navigation";
import { newRunHref } from "@/lib/start-run";

/** Opens the run page straight away; the run is started from there. The demo is started from the landing page only. */
export function RunButtons() {
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        className="cursor-pointer rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
        onClick={() => router.push(newRunHref("live"))}
      >
        Run this week's radar
      </button>
    </div>
  );
}
