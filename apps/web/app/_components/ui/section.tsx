"use client";

import { Component, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";

/** One part of a screen failing should not take the rest with it. */
export class SectionBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    // A redirect from a server action arrives as a thrown error meant for Next's own boundary; pass it on.
    unstable_rethrow(error);
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="rounded border border-neg p-3 text-sm">
          The “{this.props.name}” section could not be shown. The rest of this page is unaffected; reload to try again.
        </p>
      );
    }
    return this.props.children;
  }
}

export function Section({ id, title, aside, children, className = "" }: {
  id: string;
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    // A panel: its own border, a titled header band, then the content.
    <section id={id} aria-labelledby={`${id}-title`} className={`panel scroll-mt-20 overflow-hidden rounded-xl border border-border bg-background shadow-sm ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border bg-card px-4 py-2.5">
        <h2 id={`${id}-title`} className="text-base font-semibold">{title}</h2>
        {aside && <div className="text-xs text-muted">{aside}</div>}
      </div>
      <div className="px-4 py-4">
        <SectionBoundary name={typeof title === "string" ? title : id}>{children}</SectionBoundary>
      </div>
    </section>
  );
}
