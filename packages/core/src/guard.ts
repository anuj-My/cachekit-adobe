/**
 * Path safety. Every deletion goes through these checks, so keep them strict and tested.
 */

/** Normalize to forward slashes, resolve "." / "..", drop trailing slash. */
export function normalizePath(p: string, caseInsensitive: boolean): string {
  let s = p.trim().replace(/\\/g, "/");
  const isUnc = s.startsWith("//");
  const isAbsPosix = !isUnc && s.startsWith("/");
  const parts = s.split("/").filter((x) => x.length > 0 && x !== ".");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "..") {
      // Never climb above a drive root ("C:") or a UNC server segment.
      if (out.length > 1 || (isAbsPosix && out.length === 1)) out.pop();
    } else {
      out.push(part);
    }
  }
  s = (isUnc ? "//" : isAbsPosix ? "/" : "") + out.join("/");
  return caseInsensitive ? s.toLowerCase() : s;
}

export function segments(p: string, caseInsensitive: boolean): string[] {
  return normalizePath(p, caseInsensitive).split("/").filter(Boolean);
}

/** True if `target` is strictly inside `root` (not equal to it). */
export function isInside(root: string, target: string, caseInsensitive: boolean): boolean {
  const r = normalizePath(root, caseInsensitive);
  const t = normalizePath(target, caseInsensitive);
  if (!r || !t || r === t) return false;
  const prefix = r.endsWith("/") ? r : r + "/";
  return t.startsWith(prefix);
}

const FORBIDDEN_ROOTS = [
  "/",
  "/users",
  "/system",
  "/applications",
  "/library",
  "/volumes",
  "/private",
  "/usr",
  "/bin",
  "/etc",
  "c:/users",
  "c:/windows",
  "c:/program files",
  "c:/program files (x86)",
  "c:/programdata",
];

/**
 * Is `root` an acceptable folder to clean inside of?
 * Rejects drive roots, the home folder, its direct parents and well-known system folders.
 */
export function isSafeRoot(root: string, home: string, caseInsensitive: boolean): boolean {
  const r = normalizePath(root, true);
  const segs = r.split("/").filter(Boolean);
  if (segs.length < 2) return false; // "C:", "/Users", "/" etc.
  if (FORBIDDEN_ROOTS.includes(r)) return false;
  const h = normalizePath(home, true);
  if (h && (r === h || isInside(r, h, true))) return false; // home itself or an ancestor of home
  // Common user folders directly under home are never caches.
  const userDirs = ["desktop", "documents", "downloads", "pictures", "movies", "videos", "music", "onedrive", "appdata", "library"];
  if (h && userDirs.some((d) => r === `${h}/${d}`)) return false;
  void caseInsensitive;
  return true;
}
