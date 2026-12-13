// Durable storage for snapshots, signals and predictions, which must outlive a session.
// Uses private Vercel Blob when a store is connected; otherwise the agent's workspace
// sandbox, which is enough for `eve dev`.

type TextSandbox = {
  readTextFile(args: { path: string }): PromiseLike<string | null>;
  writeTextFile(args: { path: string; content: string }): PromiseLike<unknown>;
};

export type Store = {
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  kind: "blob" | "workspace";
};

export const hasBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export function openStore(sandbox: TextSandbox): Store {
  if (!hasBlob()) {
    return {
      kind: "workspace",
      read: async (path) => (await sandbox.readTextFile({ path: `store/${path}` })) ?? null,
      write: async (path, content) => {
        await sandbox.writeTextFile({ path: `store/${path}`, content });
      },
    };
  }
  return {
    kind: "blob",
    async read(path) {
      const { get } = await import("@vercel/blob");
      const found = await get(`radar/${path}`, { access: "private", useCache: false }).catch(() => null);
      return found ? await new Response(found.stream).text() : null;
    },
    async write(path, content) {
      const { put } = await import("@vercel/blob");
      await put(`radar/${path}`, content, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: path.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8",
      });
    },
  };
}

export async function readJson<T>(store: Store, path: string, fallback: T): Promise<T> {
  const text = await store.read(path);
  return text === null ? fallback : (JSON.parse(text) as T);
}
