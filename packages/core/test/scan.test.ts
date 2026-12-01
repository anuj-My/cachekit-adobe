import { describe, expect, it } from "vitest";
import { deleteScanned, scanLocation } from "../src/scan";
import { premierePreviewLocations, sharedMediaCacheLocations } from "../src/paths";
import type { CacheLocation, FileEntry, IFileSystem } from "../src/types";

const DAY = 86_400_000;
const NOW = 1_000 * DAY;

/** In-memory POSIX-style FS. */
function memFs(files: Record<string, { size: number; ageDays: number; link?: boolean }>, dirs: string[] = []) {
  const fileMap = new Map(Object.entries(files));
  const dirSet = new Set(dirs);
  for (const p of fileMap.keys()) {
    let d = p.slice(0, p.lastIndexOf("/"));
    while (d) {
      dirSet.add(d);
      d = d.slice(0, d.lastIndexOf("/"));
    }
  }
  const removed: string[] = [];
  const fs: IFileSystem = {
    sep: "/",
    caseInsensitive: false,
    async exists(p) {
      return dirSet.has(p) || fileMap.has(p);
    },
    async list(dir) {
      const out: FileEntry[] = [];
      for (const d of dirSet) {
        if (d.slice(0, d.lastIndexOf("/")) === dir)
          out.push({ path: d, name: d.split("/").pop()!, isDirectory: true, isSymlink: false, size: 0, mtimeMs: NOW });
      }
      for (const [p, f] of fileMap) {
        if (p.slice(0, p.lastIndexOf("/")) === dir)
          out.push({ path: p, name: p.split("/").pop()!, isDirectory: false, isSymlink: !!f.link, size: f.size, mtimeMs: NOW - f.ageDays * DAY });
      }
      return out;
    },
    async removeFile(p) {
      if (p.endsWith(".locked")) throw new Error("EBUSY");
      fileMap.delete(p);
      removed.push(p);
    },
    async removeDir(p) {
      for (const k of [...fileMap.keys(), ...dirSet]) if (k.startsWith(p + "/")) throw new Error("ENOTEMPTY");
      dirSet.delete(p);
      removed.push(p + "/");
    },
  };
  return { fs, removed, fileMap, dirSet };
}

const HOME = "/Users/a";
const ROOT = "/Users/a/Library/Application Support/Adobe/Common/Media Cache Files";
const loc: CacheLocation = { id: "m", label: "m", kind: "media-cache-files", path: ROOT };

describe("scanLocation", () => {
  it("sums files, respects age filter and skips symlinks", async () => {
    const { fs } = memFs({
      [`${ROOT}/a.cfa`]: { size: 100, ageDays: 30 },
      [`${ROOT}/sub/b.pek`]: { size: 50, ageDays: 10 },
      [`${ROOT}/new.cfa`]: { size: 999, ageDays: 1 },
      [`${ROOT}/link.cfa`]: { size: 5, ageDays: 30, link: true },
    });
    const r = await scanLocation(fs, loc, { olderThanDays: 7, now: NOW }, HOME);
    expect(r.exists).toBe(true);
    expect(r.files.map((f) => f.name).sort()).toEqual(["a.cfa", "b.pek"]);
    expect(r.totalBytes).toBe(150);

    const all = await scanLocation(fs, loc, { olderThanDays: 0, now: NOW }, HOME);
    expect(all.totalBytes).toBe(1149);
  });

  it("reports missing folders and refuses unsafe roots", async () => {
    const { fs } = memFs({});
    expect((await scanLocation(fs, loc, { olderThanDays: 0, now: NOW }, HOME)).exists).toBe(false);
    const bad = await scanLocation(fs, { ...loc, path: HOME }, { olderThanDays: 0, now: NOW }, HOME);
    expect(bad.safe).toBe(false);
    expect(bad.files).toHaveLength(0);
  });
});

describe("deleteScanned", () => {
  it("deletes files, skips locked ones, removes empty dirs, keeps root", async () => {
    const { fs, fileMap, dirSet } = memFs({
      [`${ROOT}/a.cfa`]: { size: 100, ageDays: 30 },
      [`${ROOT}/sub/b.pek`]: { size: 50, ageDays: 30 },
      [`${ROOT}/busy.locked`]: { size: 7, ageDays: 30 },
    });
    const scan = await scanLocation(fs, loc, { olderThanDays: 0, now: NOW }, HOME);
    const r = await deleteScanned(fs, scan, HOME);
    expect(r.deletedFiles).toBe(2);
    expect(r.freedBytes).toBe(150);
    expect(r.skipped).toBe(1);
    expect([...fileMap.keys()]).toEqual([`${ROOT}/busy.locked`]);
    expect(dirSet.has(`${ROOT}/sub`)).toBe(false);
    expect(dirSet.has(ROOT)).toBe(true);
  });

  it("never deletes a file outside the root even if it sneaks into the scan", async () => {
    const { fs, fileMap } = memFs({ [`${ROOT}/a.cfa`]: { size: 1, ageDays: 30 }, [`${HOME}/Documents/thesis.docx`]: { size: 1, ageDays: 30 } });
    const scan = await scanLocation(fs, loc, { olderThanDays: 0, now: NOW }, HOME);
    scan.files.push({ path: `${HOME}/Documents/thesis.docx`, name: "thesis.docx", isDirectory: false, isSymlink: false, size: 1, mtimeMs: 0 });
    scan.files.push({ path: `${ROOT}/../../thesis.docx`, name: "x", isDirectory: false, isSymlink: false, size: 1, mtimeMs: 0 });
    const r = await deleteScanned(fs, scan, HOME);
    expect(r.deletedFiles).toBe(1);
    expect(fileMap.has(`${HOME}/Documents/thesis.docx`)).toBe(true);
  });
});

describe("paths", () => {
  it("builds Windows media cache paths", () => {
    const locs = sharedMediaCacheLocations({ platform: "win32", home: "C:\\Users\\a", appData: "C:\\Users\\a\\AppData\\Roaming" });
    expect(locs[0].path).toBe("C:\\Users\\a\\AppData\\Roaming\\Adobe\\Common\\Media Cache Files");
    expect(locs[1].path).toBe("C:\\Users\\a\\AppData\\Roaming\\Adobe\\Common\\Media Cache");
  });
  it("builds macOS media cache paths", () => {
    const locs = sharedMediaCacheLocations({ platform: "darwin", home: "/Users/a" });
    expect(locs[0].path).toBe("/Users/a/Library/Application Support/Adobe/Common/Media Cache Files");
  });
  it("builds preview paths next to the project", () => {
    const locs = premierePreviewLocations("D:\\Jobs\\ad\\edit.prproj", "win32");
    expect(locs[0].path).toBe("D:\\Jobs\\ad\\Adobe Premiere Pro Video Previews");
    expect(premierePreviewLocations("", "win32")).toEqual([]);
  });
});
