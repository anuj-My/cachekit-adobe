import type { CacheLocation } from "./types";

export type Platform = "win32" | "darwin";

export interface PathEnv {
  platform: Platform;
  home: string;
  /** %APPDATA% on Windows (Roaming). Falls back to <home>\AppData\Roaming. */
  appData?: string;
}

export function sepFor(platform: Platform): "/" | "\\" {
  return platform === "win32" ? "\\" : "/";
}

export function joinPath(sep: "/" | "\\", ...parts: string[]): string {
  return parts
    .filter((p) => p.length > 0)
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, "") : p.replace(/^[\\/]+|[\\/]+$/g, "")))
    .join(sep);
}

export function dirname(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i <= 0 ? p : p.slice(0, i);
}

/** Adobe "Common" folder shared by Premiere Pro, After Effects and Media Encoder. */
export function adobeCommonDir(env: PathEnv): string {
  if (env.platform === "win32") {
    const appData = env.appData || joinPath("\\", env.home, "AppData", "Roaming");
    return joinPath("\\", appData, "Adobe", "Common");
  }
  return joinPath("/", env.home, "Library", "Application Support", "Adobe", "Common");
}

/** Default Media Cache locations (used when the user hasn't moved them in Preferences). */
export function sharedMediaCacheLocations(env: PathEnv): CacheLocation[] {
  const sep = sepFor(env.platform);
  const common = adobeCommonDir(env);
  return [
    {
      id: "media-cache-files",
      label: "Media Cache Files",
      kind: "media-cache-files",
      path: joinPath(sep, common, "Media Cache Files"),
      hint: "Conformed audio (.cfa), peak files (.pek) and indexed media. Shared by Premiere Pro, After Effects and Media Encoder.",
    },
    {
      id: "media-cache-db",
      label: "Media Cache Database",
      kind: "media-cache-db",
      path: joinPath(sep, common, "Media Cache"),
      hint: "Database that tracks the cache files. It is rebuilt automatically.",
    },
  ];
}

/** Render preview folders that Premiere creates next to the .prproj by default. */
export function premierePreviewLocations(projectPath: string, platform: Platform): CacheLocation[] {
  if (!projectPath) return [];
  const sep = sepFor(platform);
  const dir = dirname(projectPath);
  return [
    {
      id: "ppro-video-previews",
      label: "Video Previews (this project)",
      kind: "previews",
      path: joinPath(sep, dir, "Adobe Premiere Pro Video Previews"),
      hint: "Rendered timeline previews. The red/yellow render bars return after deletion.",
    },
    {
      id: "ppro-audio-previews",
      label: "Audio Previews (this project)",
      kind: "previews",
      path: joinPath(sep, dir, "Adobe Premiere Pro Audio Previews"),
    },
  ];
}

export function customLocation(path: string, index: number): CacheLocation {
  return { id: `custom-${index}`, label: "Custom folder", kind: "custom", path };
}
