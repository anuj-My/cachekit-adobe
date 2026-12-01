export type HostId = "premiere" | "aftereffects";

export type CacheKind =
  | "media-cache-files"
  | "media-cache-db"
  | "previews"
  | "disk-cache"
  | "custom";

export interface CacheLocation {
  id: string;
  label: string;
  kind: CacheKind;
  path: string;
  hint?: string;
}

export interface FileEntry {
  path: string;
  name: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  mtimeMs: number;
}

/** Minimal FS abstraction so core logic runs on Node (CEP), UXP and in tests. */
export interface IFileSystem {
  sep: "/" | "\\";
  caseInsensitive: boolean;
  exists(path: string): Promise<boolean>;
  list(dir: string): Promise<FileEntry[]>;
  removeFile(path: string): Promise<void>;
  /** Removes an EMPTY directory only. */
  removeDir(path: string): Promise<void>;
}

export type LayerKind = "adjustment" | "text";

export interface LayerOpts {
  /** 0 = host default (AE: full comp; Premiere: template duration). */
  durationSeconds?: number;
}

export interface TextOpts extends LayerOpts {
  text?: string;
}

export interface RemoveResult {
  removed: number;
  skipped: number;
}

/** Each host (Premiere UXP, AE CEP) implements this. The UI only talks to this. */
export interface IHostAdapter {
  host: HostId;
  displayName: string;
  canPurgeMemory: boolean;
  /** Extra help text shown on the Cache tab. */
  cacheHint?: string;
  /** Extra help text shown on the Layers tab. */
  layersHint?: string;
  getCacheLocations(): Promise<CacheLocation[]>;
  purgeMemory(): Promise<void>;
  addAdjustmentLayer(opts: LayerOpts): Promise<void>;
  addTextLayer(opts: TextOpts): Promise<void>;
  countLayers(kind: LayerKind): Promise<number>;
  removeLayers(kind: LayerKind): Promise<RemoveResult>;
}
