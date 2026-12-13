import Link from "next/link";
import { startRunFromForm } from "@/app/actions";
import { isSignedIn } from "@/lib/auth";
import * as f from "@/lib/format";
import { loadIndex } from "@/lib/store";
import { baseline, profile } from "@/lib/workspace";
import { ActiveRunBadge } from "./active-run";
import { SampleBadge } from "./ui/badges";
import { Term } from "./ui/trace";

/** On every screen: whose numbers these are, the current runway, and a way to run now. */
export async function TopBar() {
  const signedIn = await isSignedIn();
  if (!signedIn) {
    return (
      <Bar>
        <Link href="/briefs/sample" className="font-semibold">Runway Radar</Link>
        <span className="flex-1" />
        <Link href="/sign-in" className="rounded-lg border border-border px-3 py-1 text-sm font-medium">Sign in</Link>
      </Bar>
    );
  }
  const latest = (await loadIndex()).find((entry) => !entry.demo);
  const runway = latest?.runway ?? baseline.runway;
  return (
    <Bar>
      <Link href="/" className="flex items-center gap-2 font-semibold">
        {profile.name}
        {profile.sample && <SampleBadge />}
      </Link>
      <span className="text-sm">
        <Term name="runway">Runway</Term>{" "}
        <span className="font-semibold" data-testid="topbar-runway">{f.months(runway)}</span>
        <span className="text-muted max-sm:hidden"> {latest ? `as of ${f.date(latest.runDate)}` : "baseline, no brief yet"}</span>
      </span>
      <nav aria-label="Main" className="flex gap-3 text-sm max-sm:order-last max-sm:w-full">
        <Link className="underline-offset-4 hover:underline" href="/briefs">History</Link>
        <Link className="underline-offset-4 hover:underline" href="/watch">Watchlist</Link>
        <Link className="underline-offset-4 hover:underline" href="/droids">Droids</Link>
      </nav>
      <span className="flex-1" />
      <ActiveRunBadge />
      <form action={startRunFromForm}>
        <input type="hidden" name="kind" value="live" />
        <button type="submit" className="cursor-pointer rounded-lg bg-foreground px-3 py-1 text-sm font-medium text-background">Run now</button>
      </form>
    </Bar>
  );
}

export function TopBarSkeleton() {
  return (
    <Bar>
      <span className="font-semibold">Runway Radar</span>
    </Bar>
  );
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <header className="no-print sticky top-0 z-20 border-b border-border bg-background">
      <div className="mx-auto flex min-h-12 w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5">{children}</div>
    </header>
  );
}
