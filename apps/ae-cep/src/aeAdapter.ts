import {
  type CacheLocation,
  type IHostAdapter,
  type LayerKind,
  type PathEnv,
  sharedMediaCacheLocations,
} from "@cachekit/core";

/** Run an ExtendScript expression in After Effects and return its string result. */
export function evalScript(code: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cep = (window as any).__adobe_cep__;
    if (!cep) {
      reject(new Error("Not running inside After Effects (CEP bridge missing)."));
      return;
    }
    cep.evalScript(code, (res: string) => {
      if (typeof res === "string" && res.startsWith("ERR:")) reject(new Error(res.slice(4)));
      else if (res === "EvalScript error.") reject(new Error("ExtendScript error. Is jsx/host.jsx loaded?"));
      else resolve(res);
    });
  });
}

export function createAeAdapter(env: PathEnv): IHostAdapter {
  return {
    host: "aftereffects",
    displayName: "After Effects",
    canPurgeMemory: true,
    layersHint: "Works on the active composition. Layers start at the playhead. Locked layers are skipped. Each action is one undo step.",

    cacheHint:
      "To clean the AE Disk Cache, copy its folder from Preferences > Media & Disk Cache and add it below.",

    async getCacheLocations(): Promise<CacheLocation[]> {
      return sharedMediaCacheLocations(env);
    },

    async purgeMemory() {
      await evalScript("ck_purge()");
    },

    async addAdjustmentLayer(opts) {
      await evalScript(`ck_addAdjustment(${num(opts.durationSeconds)})`);
    },

    async addTextLayer(opts) {
      await evalScript(`ck_addText(${JSON.stringify(opts.text ?? "")}, ${num(opts.durationSeconds)})`);
    },

    async countLayers(kind: LayerKind) {
      return Number(await evalScript(`ck_count(${JSON.stringify(kind)})`)) || 0;
    },

    async removeLayers(kind: LayerKind) {
      const [removed, skipped] = (await evalScript(`ck_remove(${JSON.stringify(kind)})`)).split(",").map(Number);
      return { removed: removed || 0, skipped: skipped || 0 };
    },
  };
}

function num(n: number | undefined): number {
  return Number.isFinite(n) ? Number(n) : 0;
}
