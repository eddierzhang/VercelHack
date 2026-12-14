/** Where a new run begins. The page opens at once and starts the run itself; `t` stops a reload from starting a second one. */
export function newRunHref(kind: "sample" | "live" | "first"): string {
  return `/runs/new?kind=${kind}&t=${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
