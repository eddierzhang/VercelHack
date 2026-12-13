"use client";

import { Popover } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";

export type TraceRow = { label: string; value: string; note?: string; badge?: ReactNode };

/**
 * A number (or term) that can explain itself: hover, focus or press it to see what it was
 * worked out from.
 */
export function Trace({ children, title, rows = [], note, className = "" }: {
  children: ReactNode;
  title: string;
  rows?: TraceRow[];
  note?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => {
    if (closing.current) clearTimeout(closing.current);
    setOpen(true);
  };
  const hideSoon = () => {
    if (closing.current) clearTimeout(closing.current);
    closing.current = setTimeout(() => setOpen(false), 150);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          onFocus={show}
          onBlur={hideSoon}
          className={`cursor-help rounded-sm text-left underline decoration-dotted decoration-1 underline-offset-4 ${className}`}
        >
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          className="no-print z-50 w-80 max-w-[calc(100vw-24px)] rounded-lg border border-border bg-background p-3 text-sm font-normal text-foreground shadow-lg"
        >
          <p className="font-semibold">{title}</p>
          {rows.length > 0 && (
            <dl className="mt-2 flex flex-col gap-1.5">
              {rows.map((row) => (
                <div key={row.label}>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">{row.label}</dt>
                    <dd className="flex items-center gap-1.5 text-right font-medium">
                      {row.value}
                      {row.badge}
                    </dd>
                  </div>
                  {row.note && <p className="text-xs text-muted">{row.note}</p>}
                </div>
              ))}
            </dl>
          )}
          {note && <p className="mt-2 text-xs text-muted">{note}</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const TERMS = {
  runway: "How many months until your cash runs out, if nothing else changes. Projected month by month, capped at 36.",
  breakeven: "The first month your gross profit covers your operating costs, so you stop burning cash.",
  "net burn": "What you spend in a month beyond what you earn: operating costs minus gross profit.",
} as const;

/** A defined term. Use on the first mention on each screen. */
export function Term({ name, children }: { name: keyof typeof TERMS; children?: ReactNode }) {
  return (
    <Trace title={name.charAt(0).toUpperCase() + name.slice(1)} note={TERMS[name]}>
      {children ?? name}
    </Trace>
  );
}
