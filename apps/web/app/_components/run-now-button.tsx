"use client";

import { useRouter } from "next/navigation";
import { newRunHref } from "@/lib/start-run";

/** Opens the run page straight away; the run is started from there. */
export function RunNowButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="cursor-pointer rounded-lg bg-foreground px-3 py-1 text-sm font-medium text-background"
      onClick={() => router.push(newRunHref("live"))}
    >
      Run now
    </button>
  );
}
