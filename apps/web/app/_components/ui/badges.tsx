// The three ways a statement can be true, plus the sample-data label. Each has an icon
// and a word, so none relies on colour.

const base = "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

export function PublicBadge() {
  return (
    <span className={`${base} border-border text-muted`} title="Read from a public page">
      <span aria-hidden>●</span> public
    </span>
  );
}

export function AssumedBadge() {
  return (
    <span className={`${base} border-dashed border-warn text-warn`} title="An assumption, not a measured fact">
      <span aria-hidden>◐</span> assumed
    </span>
  );
}

export function SpeculationBadge() {
  return (
    <span className={`${base} border-dotted border-warn bg-warn-bg text-warn`} title="A guess about what may happen, from public signals">
      <span aria-hidden>?</span> speculation
    </span>
  );
}

export function SampleBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`${base} border-warn bg-warn-bg text-warn ${className}`} title="A fictional company and competitor, to show how the product works">
      Sample data
    </span>
  );
}
