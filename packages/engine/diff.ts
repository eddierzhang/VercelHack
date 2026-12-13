// Word-level before/after diff of a competitor's page, stored in the brief as segments.
import type { DiffSegment } from "./schemas.ts";

const MAX_CELLS = 4_000_000;

function words(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

function push(out: DiffSegment[], op: DiffSegment["op"], text: string) {
  if (text === "") return;
  const last = out[out.length - 1];
  if (last && last.op === op) last.text += text;
  else out.push({ op, text });
}

export function diffWords(before: string, after: string): DiffSegment[] {
  const a = words(before);
  const b = words(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start]!.trim() === b[start]!.trim()) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1]!.trim() === b[endB - 1]!.trim()) endA--, endB--;

  const out: DiffSegment[] = [];
  push(out, "same", b.slice(0, start).join(""));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;
  if (n * m > MAX_CELLS) {
    // Too different to align cheaply: show the middle as one replacement.
    push(out, "removed", midA.join(""));
    push(out, "added", midB.join(""));
  } else {
    // Longest common subsequence, filled from the end so it can be read forwards.
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * width + j] =
          midA[i]!.trim() === midB[j]!.trim()
            ? table[(i + 1) * width + j + 1]! + 1
            : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i]!.trim() === midB[j]!.trim()) push(out, "same", midB[j]!), i++, j++;
      else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) push(out, "removed", midA[i]!), i++;
      else push(out, "added", midB[j]!), j++;
    }
    while (i < n) push(out, "removed", midA[i++]!);
    while (j < m) push(out, "added", midB[j++]!);
  }
  push(out, "same", b.slice(endB).join(""));
  return out;
}
