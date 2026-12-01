import { describe, expect, it } from "vitest";
import { isInside, isSafeRoot, normalizePath } from "../src/guard";

describe("normalizePath", () => {
  it("normalizes Windows paths", () => {
    expect(normalizePath("C:\\Users\\a\\AppData\\", false)).toBe("C:/Users/a/AppData");
    expect(normalizePath("C:\\a\\.\\b\\..\\c", true)).toBe("c:/a/c");
  });
  it("never climbs above the drive root", () => {
    expect(normalizePath("C:\\..\\..\\Windows", true)).toBe("c:/windows");
    expect(normalizePath("/../../etc", false)).toBe("/etc");
  });
  it("keeps UNC prefix", () => {
    expect(normalizePath("\\\\server\\share\\cache", false)).toBe("//server/share/cache");
  });
});

describe("isInside", () => {
  const root = "C:\\Users\\a\\AppData\\Roaming\\Adobe\\Common\\Media Cache Files";
  it("accepts files inside root", () => {
    expect(isInside(root, root + "\\clip.cfa", true)).toBe(true);
    expect(isInside(root, root.toUpperCase() + "\\x\\y.pek", true)).toBe(true);
  });
  it("rejects the root itself, siblings and traversal", () => {
    expect(isInside(root, root, true)).toBe(false);
    expect(isInside(root, root + " Backup\\x.cfa", true)).toBe(false);
    expect(isInside(root, root + "\\..\\..\\secret.txt", true)).toBe(false);
  });
  it("is case-sensitive when asked", () => {
    expect(isInside("/Users/a/Cache", "/users/a/cache/x", false)).toBe(false);
  });
});

describe("isSafeRoot", () => {
  const winHome = "C:\\Users\\a";
  const macHome = "/Users/a";
  it("accepts real cache folders", () => {
    expect(isSafeRoot("C:\\Users\\a\\AppData\\Roaming\\Adobe\\Common\\Media Cache", winHome, true)).toBe(true);
    expect(isSafeRoot("/Users/a/Library/Application Support/Adobe/Common/Media Cache Files", macHome, false)).toBe(true);
    expect(isSafeRoot("D:\\AE Disk Cache", winHome, true)).toBe(true);
  });
  it("rejects dangerous roots", () => {
    for (const p of ["C:\\", "D:", "/", "/Users", "C:\\Users", "C:\\Windows", "C:\\Program Files"]) {
      expect(isSafeRoot(p, winHome, true), p).toBe(false);
    }
    expect(isSafeRoot(winHome, winHome, true)).toBe(false);
    expect(isSafeRoot("C:\\Users\\a\\Documents", winHome, true)).toBe(false);
    expect(isSafeRoot("C:\\Users\\a\\Desktop\\", winHome, true)).toBe(false);
    expect(isSafeRoot("/Users/a/Library", macHome, false)).toBe(false);
  });
});
