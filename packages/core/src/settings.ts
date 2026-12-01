export interface Settings {
  olderThanDays: number;
  customPaths: string[];
  layerDurationSeconds: number;
  defaultText: string;
}

export const DEFAULT_SETTINGS: Settings = {
  olderThanDays: 7,
  customPaths: [],
  layerDurationSeconds: 5,
  defaultText: "Your text",
};

const KEY = "cachekit.settings.v1";

interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function loadSettings(store: KV | undefined): Settings {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(store: KV | undefined, s: Settings): void {
  try {
    store?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}
