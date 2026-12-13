/** Where "Propose a change" issues are filed. */
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/eddierzhang/VercelHack";

export function issueUrl(label: "droid:add-competitor" | "droid:add-chain", title: string, body: string): string {
  const params = new URLSearchParams({ labels: label, title, body });
  return `${REPO_URL}/issues/new?${params}`;
}

/** Resolve a link stored in a brief: sample pages are files on this site. */
export function pageHref(url: string): string {
  return /^https?:\/\//.test(url) ? url : `/${url.replace(/^\/+/, "")}`;
}
