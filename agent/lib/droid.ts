// Runs a Factory Droid against a fresh clone of the repo in its own Vercel Sandbox
// (or a scratch directory during local development), then pushes a branch.

import { pickBackend } from "./fanout";

export const DROIDS = ["add-competitor", "add-chain"] as const;
export type DroidName = (typeof DROIDS)[number];

export type DroidRun = {
  status: "pushed" | "no_changes" | "droid_failed" | "setup_failed";
  branch: string | null;
  checksPassed: boolean;
  checks: string; // output of the repo checks the droid's change must pass
  droidLog: string; // tail of the droid's own output
  changedFiles: string[];
  seconds: number;
};

export function repoConfig() {
  const token = process.env.GITHUB_TOKEN;
  const factoryKey = process.env.FACTORY_API_KEY;
  const missing = [!token && "GITHUB_TOKEN", !factoryKey && "FACTORY_API_KEY"].filter(Boolean);
  if (missing.length) throw new Error(`Set ${missing.join(" and ")} in the project's environment to run droids.`);
  return {
    token: token!,
    factoryKey: factoryKey!,
    repo: process.env.GITHUB_REPO ?? "eddierzhang/VercelHack",
    base: process.env.GITHUB_BASE_BRANCH ?? "main",
  };
}

// Every step writes its result to a file, so a failure still reports what happened.
const SCRIPT = String.raw`
set -uo pipefail
echo setup_failed > status.txt
: > checks.txt; : > droid.log; : > changed.txt
git clone --quiet --depth 1 --branch "$BASE" "https://x-access-token:$GITHUB_TOKEN@github.com/$REPO.git" repo || exit 0
cd repo
if ! command -v droid >/dev/null 2>&1; then
  curl -fsSL https://app.factory.ai/cli | sh >/dev/null 2>&1
  export PATH="$HOME/.local/bin:$PATH"
fi
command -v droid >/dev/null 2>&1 || exit 0
npm ci --silent --no-audit --no-fund >/dev/null 2>&1 || npm install --silent --no-audit --no-fund >/dev/null 2>&1

if ! droid exec --auto low "$(cat ../task.txt)" > ../droid.log 2>&1; then
  echo droid_failed > ../status.txt; exit 0
fi
git add -A
if git diff --cached --quiet; then echo no_changes > ../status.txt; exit 0; fi
git diff --cached --name-only > ../changed.txt

ok=1
{ echo '$ npm run typecheck'; npm run -s typecheck 2>&1 && echo '→ passed' || { echo '→ FAILED'; ok=0; }; } >> ../checks.txt
{ echo; echo '$ npm run check:chains'; npm run -s check:chains 2>&1 && echo '→ passed' || { echo '→ FAILED'; ok=0; }; } >> ../checks.txt
echo $ok > ../checks_ok.txt

git checkout --quiet -b "$BRANCH"
git -c user.name="factory-droid" -c user.email="droid@users.noreply.github.com" commit --quiet -m "$TITLE"
git push --quiet origin "$BRANCH" 2>&1 | sed "s/$GITHUB_TOKEN/***/g" >> ../droid.log
echo pushed > ../status.txt
`;

const OUTPUTS = ["status.txt", "checks.txt", "checks_ok.txt", "droid.log", "changed.txt"] as const;

function scrub(text: string, secrets: string[]) {
  return secrets.reduce((t, s) => (s ? t.split(s).join("***") : t), text);
}

export async function runDroid(opts: { droid: DroidName; title: string; task: string; branch: string }): Promise<DroidRun> {
  const cfg = repoConfig();
  const prompt =
    `Use the ${opts.droid} droid (.factory/droids/${opts.droid}.md) for this task.\n\n` +
    `Title: ${opts.title}\n\n${opts.task}\n\n` +
    "Make only the change the task asks for. Do not commit or push; the caller does that.";
  const env = {
    GITHUB_TOKEN: cfg.token,
    FACTORY_API_KEY: cfg.factoryKey,
    REPO: cfg.repo,
    BASE: cfg.base,
    BRANCH: opts.branch,
    TITLE: opts.title,
  };
  const started = Date.now();
  const out: Record<string, string> = {};

  if (pickBackend() === "vercel") {
    const { Sandbox } = await import("@vercel/sandbox");
    const sandbox = await Sandbox.create({
      resources: { vcpus: 2 },
      timeout: 30 * 60 * 1000,
      env,
      tags: { app: "runway-radar", job: `droid-${opts.droid}` },
    });
    try {
      await sandbox.writeFiles([
        { path: "run.sh", content: SCRIPT },
        { path: "task.txt", content: prompt },
      ]);
      await sandbox.runCommand("bash", ["run.sh"], { timeoutMs: 25 * 60 * 1000 });
      for (const f of OUTPUTS) out[f] = (await sandbox.readFileToBuffer({ path: f }))?.toString("utf8") ?? "";
    } finally {
      await sandbox.stop().catch(() => undefined);
    }
  } else {
    const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { execFile } = await import("node:child_process");
    const dir = await mkdtemp(join(tmpdir(), "droid-"));
    try {
      await writeFile(join(dir, "run.sh"), SCRIPT);
      await writeFile(join(dir, "task.txt"), prompt);
      await new Promise<void>((resolve) =>
        execFile("bash", ["run.sh"], { cwd: dir, env: { ...process.env, ...env }, timeout: 25 * 60 * 1000 }, () => resolve()),
      );
      for (const f of OUTPUTS) out[f] = await readFile(join(dir, f), "utf8").catch(() => "");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const secrets = [cfg.token, cfg.factoryKey];
  const status = (out["status.txt"]?.trim() || "setup_failed") as DroidRun["status"];
  return {
    status,
    branch: status === "pushed" ? opts.branch : null,
    checksPassed: out["checks_ok.txt"]?.trim() === "1",
    checks: scrub(out["checks.txt"] ?? "", secrets).slice(-4000),
    droidLog: scrub(out["droid.log"] ?? "", secrets).slice(-3000),
    changedFiles: (out["changed.txt"] ?? "").split("\n").filter(Boolean),
    seconds: Math.round((Date.now() - started) / 1000),
  };
}

export async function github(path: string, init: { method?: string; body?: unknown } = {}) {
  const { token, repo } = repoConfig();
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${String(json.message ?? "request failed")}`);
  return json;
}
