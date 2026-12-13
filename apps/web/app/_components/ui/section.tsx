"use client";

import { Component, type ReactNode } from "react";

/** One part of a screen failing should not take the rest with it. */
export class SectionBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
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
    <section id={id} aria-labelledby={`${id}-title`} className={`scroll-mt-20 ${className}`}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={`${id}-title`} className="text-base font-semibold">{title}</h2>
        {aside && <div className="text-xs text-muted">{aside}</div>}
      </div>
      <SectionBoundary name={typeof title === "string" ? title : id}>{children}</SectionBoundary>
    </section>
  );
}
