// Runs a Factory Droid against a fresh clone of the repo in its own Vercel Sandbox
// (or a scratch directory during local development), checks its change, pushes a
// branch and opens a pull request. Each step reports progress as it finishes.

import { z } from "zod";

import { pickBackend } from "./fanout";

export const DROIDS = ["add-competitor", "add-chain"] as const;
export type DroidName = (typeof DROIDS)[number];

export const droidInput = z.object({
  droid: z.enum(DROIDS),
  title: z.string().min(5).max(120).describe("Short PR title, e.g. 'Add competitor tl;dv'."),
  task: z.string().min(10).describe("The task's full text: what to add, with every URL and number the person gave."),
  taskRef: z.string().describe("Where the request came from: the Board task's ID or link, or 'the Droid dashboard'."),
});


export const STEPS = [
  { id: "clone", label: "Clone the repo" },
  { id: "install", label: "Install the Droid CLI and packages" },
  { id: "droid", label: "Droid makes the change" },
  { id: "checks", label: "Run typecheck and check:chains" },
  { id: "push", label: "Push a branch" },
  { id: "pr", label: "Open the pull request" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];
export type StepState = "waiting" | "running" | "done" | "failed" | "skipped";

export type DroidProgress = {
  runId: string;
  droid: DroidName;
  title: string;
  taskRef: string;
  steps: { id: StepId; label: string; state: StepState; seconds?: number }[];
  changedFiles: string[];
  checks: string;
  checksPassed: boolean | null;
  prUrl: string | null;
  prNumber: number | null;
  outcome: "running" | "opened" | "no_changes" | "failed";
  error: string | null;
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

// Each step is its own script; it exits non-zero on failure and leaves files for the caller.
const PRELUDE = 'set -uo pipefail\nexport PATH="$HOME/.local/bin:$PATH"\n';
const SCRIPTS: Record<Exclude<StepId, "pr">, string> = {
  clone: 'git clone --quiet --depth 1 --branch "$BASE" "https://x-access-token:$GITHUB_TOKEN@github.com/$REPO.git" repo',
  install: [
    "command -v droid >/dev/null 2>&1 || curl -fsSL https://app.factory.ai/cli | sh >/dev/null 2>&1",
    "command -v droid >/dev/null 2>&1 || { echo 'Droid CLI did not install' >&2; exit 1; }",
    "cd repo && { npm ci --silent --no-audit --no-fund >/dev/null 2>&1 || npm install --silent --no-audit --no-fund >/dev/null 2>&1; }",
  ].join("\n"),
  droid: [
    'cd repo && droid exec --auto low "$(cat ../task.txt)" > ../droid.log 2>&1 || exit 1',
    "git add -A",
    "git diff --cached --name-only > ../changed.txt",
  ].join("\n"),
  checks: [
    "cd repo; ok=1",
    "{ echo '$ npm run typecheck'; npm run -s typecheck 2>&1 && echo '→ passed' || { echo '→ FAILED'; ok=0; }; } >> ../checks.txt",
    "{ echo; echo '$ npm run check:chains'; npm run -s check:chains 2>&1 && echo '→ passed' || { echo '→ FAILED'; ok=0; }; } >> ../checks.txt",
    "echo $ok > ../checks_ok.txt",
  ].join("\n"),
  push: [
    'cd repo && git checkout --quiet -b "$BRANCH"',
    'git -c user.name="factory-droid" -c user.email="droid@users.noreply.github.com" commit --quiet -m "$TITLE"',
    'git push --quiet origin "$BRANCH" 2>&1',
  ].join("\n"),
};

type Box = {
  write(path: string, content: string): Promise<void>;
  run(script: string): Promise<{ ok: boolean; stderr: string }>;
  read(path: string): Promise<string>;
  close(): Promise<void>;
};

async function openBox(env: Record<string, string>): Promise<Box> {
  if (pickBackend() === "vercel") {
    const { Sandbox } = await import("@vercel/sandbox");
    const sandbox = await Sandbox.create({
      resources: { vcpus: 2 },
      timeout: 30 * 60 * 1000,
      env,
      tags: { app: "runway-radar", job: "droid" },
    });
    return {
      write: async (path, content) => sandbox.writeFiles([{ path, content }]),
      run: async (script) => {
        const r = await sandbox.runCommand("bash", ["-c", PRELUDE + script], { timeoutMs: 20 * 60 * 1000 });
        return { ok: r.exitCode === 0, stderr: await r.stderr() };
      },
      read: async (path) => (await sandbox.readFileToBuffer({ path }))?.toString("utf8") ?? "",
      close: async () => {
        await sandbox.stop().catch(() => undefined);
        // Remove the sandbox and its snapshot so finished runs don't pile up in the project.
        await sandbox.delete({ deleteOrphanSnapshots: true }).catch(() => undefined);
      },
    };
  }
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFile } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "droid-"));
  return {
    write: (path, content) => writeFile(join(dir, path), content),
    run: (script) =>
      new Promise((resolve) =>
        execFile(
          "bash",
          ["-c", PRELUDE + script],
          { cwd: dir, env: { ...process.env, ...env }, timeout: 20 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 },
          (err, _stdout, stderr) => resolve({ ok: !err, stderr: String(stderr) }),
        ),
      ),
    read: (path) => readFile(join(dir, path), "utf8").catch(() => ""),
    close: () => rm(dir, { recursive: true, force: true }),
  };
}

function scrub(text: string, secrets: string[]) {
  return secrets.reduce((t, s) => (s ? t.split(s).join("***") : t), text);
}

export async function openDroidPr(
  opts: { droid: DroidName; title: string; task: string; taskRef: string },
  emit: (p: DroidProgress) => void,
): Promise<DroidProgress> {
  const cfg = repoConfig();
  const secrets = [cfg.token, cfg.factoryKey];
  const slug = opts.taskRef.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(-40).toLowerCase() || "task";
  const branch = `droid/${opts.droid}-${slug}-${Date.now().toString(36)}`;
  const p: DroidProgress = {
    runId: branch,
    droid: opts.droid,
    title: opts.title,
    taskRef: opts.taskRef,
    steps: STEPS.map((s) => ({ id: s.id, label: s.label, state: "waiting" })),
    changedFiles: [],
    checks: "",
    checksPassed: null,
    prUrl: null,
    prNumber: null,
    outcome: "running",
    error: null,
  };
  const step = (id: StepId) => p.steps.find((s) => s.id === id)!;
  const finish = (outcome: DroidProgress["outcome"], error: string | null = null) => {
    p.outcome = outcome;
    p.error = error && scrub(error, secrets).slice(-1500);
    for (const s of p.steps) if (s.state === "waiting") s.state = "skipped";
    emit({ ...p });
    return p;
  };
  emit({ ...p });

  const box = await openBox({
    GITHUB_TOKEN: cfg.token,
    FACTORY_API_KEY: cfg.factoryKey,
    REPO: cfg.repo,
    BASE: cfg.base,
    BRANCH: branch,
    TITLE: opts.title,
  });
  try {
    await box.write(
      "task.txt",
      `Use the ${opts.droid} droid (.factory/droids/${opts.droid}.md) for this task.\n\n` +
        `Title: ${opts.title}\n\n${opts.task}\n\n` +
        "Make only the change the task asks for. Do not commit or push; the caller does that.",
    );
    for (const id of ["clone", "install", "droid", "checks", "push"] as const) {
      const s = step(id);
      s.state = "running";
      emit({ ...p });
      const started = Date.now();
      const r = await box.run(SCRIPTS[id]);
      s.seconds = Math.round((Date.now() - started) / 1000);

      if (id === "droid") {
        p.changedFiles = (await box.read("changed.txt")).split("\n").filter(Boolean);
        if (!r.ok) {
          s.state = "failed";
          return finish("failed", (await box.read("droid.log")).slice(-1500) || r.stderr);
        }
        if (!p.changedFiles.length) {
          s.state = "done";
          return finish("no_changes");
        }
      }
      if (id === "checks") {
        p.checks = scrub(await box.read("checks.txt"), secrets).slice(-4000);
        p.checksPassed = (await box.read("checks_ok.txt")).trim() === "1";
        s.state = p.checksPassed ? "done" : "failed"; // a failing check still opens a draft PR
        emit({ ...p });
        continue;
      }
      if (!r.ok) {
        s.state = "failed";
        return finish("failed", r.stderr);
      }
      s.state = "done";
      emit({ ...p });
    }
  } finally {
    await box.close();
  }

  const pr = step("pr");
  pr.state = "running";
  emit({ ...p });
  try {
    const created = await github("/pulls", {
      method: "POST",
      body: {
        title: opts.title,
        head: branch,
        base: cfg.base,
        draft: !p.checksPassed,
        body:
          `Opened by a Factory Droid (\`${opts.droid}\`) for ${opts.taskRef}.\n\n` +
          `**Task**\n\n${opts.task}\n\n**Files changed**\n\n${p.changedFiles.map((f) => `- \`${f}\``).join("\n")}\n\n` +
          `**Checks** (${p.checksPassed ? "passed" : "FAILED, opened as draft"})\n\n\`\`\`\n${p.checks}\n\`\`\`\n\n` +
          "Review before merging. Merging deploys a new agent version.",
      },
    });
    p.prUrl = String(created.html_url);
    p.prNumber = Number(created.number);
    pr.state = "done";
    return finish("opened");
  } catch (err) {
    pr.state = "failed";
    return finish("failed", err instanceof Error ? err.message : String(err));
  }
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
