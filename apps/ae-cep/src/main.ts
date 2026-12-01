import { mountApp } from "@cachekit/ui";
import { createAeAdapter } from "./aeAdapter";
import { cepRequire, createNodeFs } from "./nodeFs";

function start() {
  const root = document.getElementById("root")!;
  try {
    const os = cepRequire<typeof import("os")>("os");
    const proc = cepRequire<typeof import("process")>("process");
    const platform = proc.platform === "win32" ? "win32" : "darwin";
    const home = os.homedir();
    const env = { platform, home, appData: proc.env.APPDATA } as const;
    mountApp(root, {
      adapter: createAeAdapter(env),
      fs: createNodeFs(),
      home,
      storage: window.localStorage,
    });
  } catch (e) {
    root.textContent = `CacheKit failed to start: ${e instanceof Error ? e.message : String(e)}`;
  }
}

start();
