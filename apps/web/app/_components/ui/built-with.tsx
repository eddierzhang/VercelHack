// What the product is built on, and what each piece does here. Shown on the landing page
// and, as one line, at the foot of every screen.
export const BUILT_WITH = [
  { name: "eve", href: "https://eve.dev", role: "The agent", does: "Runs the weekly scan as a durable session: its tools, its Monday schedule and its event stream that the run page follows live." },
  { name: "Vercel Sandbox", href: "https://vercel.com/docs/vercel-sandbox", role: "Isolation", does: "Each competitor's pages are fetched in their own sandbox. The runway figures are computed in a sandbox with no internet access." },
  { name: "AI Gateway", href: "https://vercel.com/ai-gateway", role: "The model", does: "Routes the agent's model calls: judging which page changes matter, finding similar competitors, and reading what-if questions." },
  { name: "Vercel Blob", href: "https://vercel.com/docs/vercel-blob", role: "Memory", does: "A private store for last week's copy of every page, each published brief, predictions and the competitors a scan added." },
  { name: "Next.js", href: "https://nextjs.org", role: "The site", does: "Server components load each brief; sliders and what-ifs rerun the runway engine in your browser, with no round trip." },
  { name: "Factory Droids", href: "https://factory.ai", role: "Reviewed changes", does: "A labelled GitHub issue has a droid open a pull request to change a watched competitor or a chain's assumptions." },
] as const;

export function BuiltWithCards() {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {BUILT_WITH.map((item) => (
        <li key={item.name} className="rounded-xl border border-border bg-background p-4 shadow-sm">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">{item.role}</p>
          <p className="mt-0.5 font-semibold">
            <a className="underline-offset-4 hover:underline" href={item.href} target="_blank" rel="noreferrer">{item.name}</a>
          </p>
          <p className="mt-1 text-sm text-muted">{item.does}</p>
        </li>
      ))}
    </ul>
  );
}

/** One line for the foot of every screen. */
export function BuiltWithFooter() {
  return (
    <footer className="no-print mt-auto border-t border-border px-4 py-3 text-xs text-muted">
      <p className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">Built with</span>
        {BUILT_WITH.map((item, index) => (
          <span key={item.name} className="flex items-center gap-x-2">
            {index > 0 && <span aria-hidden>·</span>}
            <a className="underline-offset-4 hover:underline" href={item.href} target="_blank" rel="noreferrer" title={item.does}>{item.name}</a>
          </span>
        ))}
      </p>
    </footer>
  );
}
