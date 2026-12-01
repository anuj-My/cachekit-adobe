import type { FileEntry, IFileSystem } from "@cachekit/core";

declare const require: (name: string) => any;

/**
 * UXP `fs` with `localFileSystem: "fullAccess"`.
 * SPIKE (Phase 0): confirm whether UXP fs needs a "file:" scheme for absolute paths on this
 * Premiere version. We try the plain path first, then fall back to "file:" and remember what worked.
 */
export function createUxpFs(platform: "win32" | "darwin"): IFileSystem {
  const fs = require("fs");
  let useScheme: boolean | undefined;

  async function call<T>(fn: (p: string) => Promise<T>, p: string): Promise<T> {
    if (useScheme === undefined) {
      try {
        const r = await fn(p);
        useScheme = false;
        return r;
      } catch (e) {
        try {
          const r = await fn("file:" + p);
          useScheme = true;
          return r;
        } catch {
          throw e;
        }
      }
    }
    return fn(useScheme ? "file:" + p : p);
  }

  const sep = platform === "win32" ? "\\" : "/";
  const join = (dir: string, name: string) => (dir.endsWith(sep) ? dir + name : dir + sep + name);

  return {
    sep,
    caseInsensitive: true, // default Windows/macOS file systems
    async exists(p) {
      try {
        await call((x) => fs.lstat(x), p);
        return true;
      } catch {
        return false;
      }
    },
    async list(dir) {
      const names: string[] = await call((x) => fs.readdir(x), dir);
      const out: FileEntry[] = [];
      for (const name of names) {
        const full = join(dir, name);
        try {
          const st: any = await call((x) => fs.lstat(x), full);
          out.push({
            path: full,
            name,
            isDirectory: !!st.isDirectory?.(),
            isSymlink: !!st.isSymbolicLink?.(),
            size: Number(st.size) || 0,
            mtimeMs: Number(st.mtimeMs ?? (st.mtime ? new Date(st.mtime).getTime() : 0)),
          });
        } catch {
          /* vanished or no permission */
        }
      }
      return out;
    },
    async removeFile(p) {
      await call((x) => fs.unlink(x), p);
    },
    async removeDir(p) {
      await call((x) => fs.rmdir(x), p);
    },
  };
}
