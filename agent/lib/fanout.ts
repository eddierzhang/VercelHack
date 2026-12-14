// Runs work in isolated boxes: one Vercel Sandbox per job in production,
// one host process in a scratch directory during local development.

export type BoxFile = { path: string; content: string };
export type BoxJob = {
  name: string;
  files: BoxFile[];
  command: string; // shell command, run from the box's working directory
  needsNumpy?: boolean;
  outputFile?: string; // read this file back instead of stdout
  internet?: boolean; // keep network access while the command runs (page fetches); default: cut off
};
export type BoxResult = { name: string; output: string; seconds: number };

export type Backend = "vercel" | "local";

export function pickBackend(): Backend {
  const forced = process.env.RADAR_BACKEND;
  if (forced === "vercel" || forced === "local") return forced;
  return process.env.VERCEL || process.env.VERCEL_OIDC_TOKEN ? "vercel" : "local";
}

export function describeBackend(backend: Backend, jobs: number): string {
  return backend === "vercel"
    ? `${jobs} Vercel Sandboxes (one per job)`
    : `${jobs} local processes (one per job)`;
}

const PIP_NUMPY =
  'python3 -c "import numpy" 2>/dev/null || python3 -m pip install --quiet numpy ' +
  "|| python3 -m pip install --quiet --break-system-packages numpy";

// Vercel limits how many vCPUs an account may start per minute. A scan starts about ten job
// boxes, so they are kept small, started a few at a time, and retried when the limit says wait.
const MAX_BOXES_AT_ONCE = 3;
let boxesRunning = 0;
const boxQueue: (() => void)[] = [];

async function withBoxSlot<T>(work: () => Promise<T>): Promise<T> {
  if (boxesRunning >= MAX_BOXES_AT_ONCE) await new Promise<void>((resolve) => boxQueue.push(resolve));
  else boxesRunning++;
  try {
    return await work();
  } finally {
    const next = boxQueue.shift();
    if (next) next(); // hand the slot straight to the next job
    else boxesRunning--;
  }
}

const isStartLimit = (error: unknown) =>
  /vCPU|allocation rate|rate limit|too many requests|\b429\b/i.test(error instanceof Error ? error.message : String(error));

/** Starts a box, waiting and trying again while the account's start-rate limit is in the way. */
async function startBox<T>(create: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await create();
    } catch (error) {
      if (!isStartLimit(error) || attempt >= 7) throw error;
      // The limit asks for about 5 seconds; wait a little longer each time, up to 30.
      await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 6_000 * (attempt + 1))));
    }
  }
}

async function runInVercelSandbox(job: BoxJob): Promise<string> {
  return withBoxSlot(() => runInOneBox(job));
}

async function runInOneBox(job: BoxJob): Promise<string> {
  const { Sandbox } = await import("@vercel/sandbox");
  const sandbox = await startBox(() => Sandbox.create({
    // One vCPU is plenty for a page fetch or the runway script, and halves what each box
    // counts against the start-rate limit.
    resources: { vcpus: 1 },
    timeout: 10 * 60 * 1000,
    // A job box is thrown away when its command ends. Without this, stopping it saves its
    // whole filesystem as a snapshot that counts against the account's storage for 30 days.
    persistent: false,
    tags: { app: "runway-radar", job: job.name.slice(0, 60) },
  }));
  try {
    await sandbox.writeFiles(job.files.map((f) => ({ path: f.path, content: f.content })));
    if (job.needsNumpy) {
      const setup = await sandbox.runCommand("bash", ["-lc", PIP_NUMPY]);
      if (setup.exitCode !== 0) throw new Error(`numpy install failed: ${await setup.stderr()}`);
    }
    // Jobs that don't fetch pages run with the box cut off from the internet.
    if (!job.internet) await sandbox.updateNetworkPolicy("deny-all");
    const run = await sandbox.runCommand("bash", ["-lc", job.command]);
    if (run.exitCode !== 0) throw new Error(`${job.name} failed: ${await run.stderr()}`);
    if (!job.outputFile) return await run.stdout();
    const buf = await sandbox.readFileToBuffer({ path: job.outputFile });
    if (!buf) throw new Error(`${job.name}: ${job.outputFile} was not written`);
    return buf.toString("utf8");
  } finally {
    await sandbox.stop().catch(() => undefined);
    // Remove the box and anything it did save.
    await sandbox.delete({ deleteOrphanSnapshots: true }).catch(() => undefined);
  }
}

async function runLocally(job: BoxJob): Promise<string> {
  const { mkdtemp, writeFile, readFile, rm, mkdir } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, dirname } = await import("node:path");
  const { execFile } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), `box-${job.name.replace(/[^a-z0-9_-]/gi, "_")}-`));
  const sh = (cmd: string) =>
    new Promise<string>((resolve, reject) =>
      execFile("bash", ["-c", cmd], { cwd: dir, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) =>
        err ? reject(new Error(`${job.name} failed: ${stderr || err.message}`)) : resolve(stdout),
      ),
    );
  try {
    for (const f of job.files) {
      await mkdir(dirname(join(dir, f.path)), { recursive: true });
      await writeFile(join(dir, f.path), f.content);
    }
    const stdout = await sh(job.command);
    return job.outputFile ? await readFile(join(dir, job.outputFile), "utf8") : stdout;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function runJobs(jobs: BoxJob[], backend: Backend = pickBackend()): Promise<BoxResult[]> {
  return Promise.all(
    jobs.map(async (job) => {
      const started = Date.now();
      const output = backend === "vercel" ? await runInVercelSandbox(job) : await runLocally(job);
      return { name: job.name, output, seconds: (Date.now() - started) / 1000 };
    }),
  );
}
