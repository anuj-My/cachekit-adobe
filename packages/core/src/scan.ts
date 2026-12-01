import { isInside, isSafeRoot } from "./guard";
import type { CacheLocation, FileEntry, IFileSystem } from "./types";

export interface ScanFilter {
  /** Only include files last modified more than N days ago. 0 = everything. */
  olderThanDays: number;
  now: number;
}

export interface ScanResult {
  location: CacheLocation;
  exists: boolean;
  safe: boolean;
  files: FileEntry[];
  /** Sub-directories, deepest first (for empty-folder cleanup). */
  dirs: string[];
  totalBytes: number;
  errors: string[];
}

export interface DeleteResult {
  deletedFiles: number;
  freedBytes: number;
  skipped: number;
  errors: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function scanLocation(
  fs: IFileSystem,
  location: CacheLocation,
  filter: ScanFilter,
  home: string,
): Promise<ScanResult> {
  const result: ScanResult = {
    location,
    exists: false,
    safe: isSafeRoot(location.path, home, fs.caseInsensitive),
    files: [],
    dirs: [],
    totalBytes: 0,
    errors: [],
  };
  if (!result.safe) {
    result.errors.push("This folder is not allowed as a cache root (too broad or a system/user folder).");
    return result;
  }
  result.exists = await fs.exists(location.path);
  if (!result.exists) return result;

  const cutoff = filter.olderThanDays > 0 ? filter.now - filter.olderThanDays * DAY_MS : Infinity;
  const stack: { dir: string; depth: number }[] = [{ dir: location.path, depth: 0 }];
  const dirsWithDepth: { path: string; depth: number }[] = [];

  while (stack.length) {
    const { dir, depth } = stack.pop()!;
    let entries: FileEntry[];
    try {
      entries = await fs.list(dir);
    } catch (e) {
      result.errors.push(`${dir}: ${String(e)}`);
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymlink) continue; // never follow or delete links
      if (entry.isDirectory) {
        stack.push({ dir: entry.path, depth: depth + 1 });
        dirsWithDepth.push({ path: entry.path, depth: depth + 1 });
      } else if (entry.mtimeMs < cutoff) {
        result.files.push(entry);
        result.totalBytes += entry.size;
      }
    }
  }
  result.dirs = dirsWithDepth.sort((a, b) => b.depth - a.depth).map((d) => d.path);
  return result;
}

export async function deleteScanned(
  fs: IFileSystem,
  scan: ScanResult,
  home: string,
  onProgress?: (done: number, total: number) => void,
): Promise<DeleteResult> {
  const out: DeleteResult = { deletedFiles: 0, freedBytes: 0, skipped: 0, errors: [] };
  const root = scan.location.path;
  if (!isSafeRoot(root, home, fs.caseInsensitive)) {
    out.errors.push(`Refusing to delete inside unsafe root: ${root}`);
    return out;
  }
  const total = scan.files.length;
  for (let i = 0; i < total; i++) {
    const file = scan.files[i];
    if (!isInside(root, file.path, fs.caseInsensitive)) {
      out.skipped++;
      out.errors.push(`Outside cache root, skipped: ${file.path}`);
      continue;
    }
    try {
      await fs.removeFile(file.path);
      out.deletedFiles++;
      out.freedBytes += file.size;
    } catch {
      out.skipped++; // usually locked / in use: fine, skip it
    }
    if (onProgress && (i % 50 === 0 || i === total - 1)) onProgress(i + 1, total);
  }
  // Remove now-empty sub-folders (never the root itself).
  for (const dir of scan.dirs) {
    if (!isInside(root, dir, fs.caseInsensitive)) continue;
    try {
      await fs.removeDir(dir);
    } catch {
      /* not empty or locked */
    }
  }
  return out;
}
