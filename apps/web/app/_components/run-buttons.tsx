"use client";

import { useRouter } from "next/navigation";
import { newRunHref } from "@/lib/start-run";

/** Each button opens the run page straight away; the run is started from there. */
export function RunButtons({ primary }: { primary: "sample" | "live" }) {
  const router = useRouter();
  const style = (kind: "sample" | "live") =>
    `cursor-pointer rounded-lg px-4 py-2 text-sm font-medium ${kind === primary ? "bg-foreground text-background" : "border border-border"}`;
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className={style("sample")} onClick={() => router.push(newRunHref("sample"))}>
        See it with sample data
      </button>
      <button type="button" className={style("live")} onClick={() => router.push(newRunHref("live"))}>
        Run this week's radar
      </button>
    </div>
  );
}
