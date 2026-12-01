import type { FileEntry, IFileSystem } from "@cachekit/core";

/** Node.js `require` exposed by CEP when --enable-nodejs is on. */
export function cepRequire<T = any>(name: string): T {
  const w = window as any;
  const req = w.cep_node?.require ?? w.require;
  if (!req) throw new Error("Node.js is not enabled in this CEP panel (check --enable-nodejs in manifest.xml).");
  return req(name);
}

export function createNodeFs(): IFileSystem {
  const fsp = cepRequire<typeof import("fs")>("fs").promises;
  const path = cepRequire<typeof import("path")>("path");
  const isWin = cepRequire<typeof import("process")>("process").platform === "win32";

  return {
    sep: isWin ? "\\" : "/",
    caseInsensitive: isWin || cepRequire<typeof import("process")>("process").platform === "darwin",
    async exists(p) {
      try {
        await fsp.access(p);
        return true;
      } catch {
        return false;
      }
    },
    async list(dir) {
      const names = await fsp.readdir(dir);
      const out: FileEntry[] = [];
      for (const name of names) {
        const full = path.join(dir, name);
        try {
          const st = await fsp.lstat(full);
          out.push({
            path: full,
            name,
            isDirectory: st.isDirectory(),
            isSymlink: st.isSymbolicLink(),
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
        } catch {
          /* vanished or no permission */
        }
      }
      return out;
    },
    async removeFile(p) {
      await fsp.unlink(p);
    },
    async removeDir(p) {
      await fsp.rmdir(p); // fails unless empty: intentional
    },
  };
}
