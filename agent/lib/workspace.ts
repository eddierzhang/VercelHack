// Helpers for the files eve seeds into the agent's own sandbox from agent/sandbox/workspace/.

type TextSandbox = {
  readTextFile(args: { path: string }): PromiseLike<string | null>;
  writeTextFile(args: { path: string; content: string }): PromiseLike<unknown>;
};

export async function readRequired(sandbox: TextSandbox, path: string): Promise<string> {
  const text = await sandbox.readTextFile({ path });
  if (text === null) throw new Error(`Missing ${path} in the agent workspace`);
  return text;
}

export function runDir(runId: string): string {
  if (!/^[0-9]{8}-[0-9]{6}$/.test(runId)) throw new Error(`Invalid run id ${runId}`);
  return `runs/${runId}`;
}

export function newRunId(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-` +
    `${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`
  );
}
