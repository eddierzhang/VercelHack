import type { DiffSegment } from "@engine/schemas";

const CONTEXT = 90;

/**
 * Before and after text from a competitor's page. Removed words are struck through and
 * marked "removed"; added words are underlined and marked "added". Long unchanged
 * stretches are shortened.
 */
export function PageDiff({ segments }: { segments: readonly DiffSegment[] }) {
  if (segments.every((s) => s.op === "same")) return <p className="text-sm text-muted">No difference in the saved text.</p>;
  return (
    <p className="whitespace-pre-wrap rounded border border-border bg-card p-3 text-sm leading-6">
      {segments.map((segment, index) => {
        if (segment.op === "removed") {
          return (
            <del key={index} className="rounded bg-removed-bg px-0.5">
              <span className="sr-only"> removed: </span>
              {segment.text}
            </del>
          );
        }
        if (segment.op === "added") {
          return (
            <ins key={index} className="rounded bg-added-bg px-0.5 font-medium underline">
              <span className="sr-only"> added: </span>
              {segment.text}
            </ins>
          );
        }
        const first = index === 0;
        const final = index === segments.length - 1;
        const text = segment.text;
        if (text.length <= CONTEXT * 2) return <span key={index}>{text}</span>;
        return (
          <span key={index} className="text-muted">
            {first ? "" : text.slice(0, CONTEXT)}
            {" … "}
            {final ? "" : text.slice(-CONTEXT)}
          </span>
        );
      })}
    </p>
  );
}
