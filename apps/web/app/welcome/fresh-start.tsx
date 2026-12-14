"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { newRunHref } from "@/lib/start-run";
import { startFresh } from "./actions";

/** A landing-page button that clears what earlier visits left behind, then goes on. */
export function FreshStart({ to, className, children }: { to: "demo" | "app"; className: string; children: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={`cursor-pointer disabled:opacity-60 ${className}`}
      onClick={async () => {
        setBusy(true);
        try {
          await startFresh();
        } catch {
          // going on matters more than the clean-up
        }
        router.push(to === "demo" ? newRunHref("sample") : "/");
      }}
    >
      {busy ? "Starting fresh…" : children}
    </button>
  );
}
