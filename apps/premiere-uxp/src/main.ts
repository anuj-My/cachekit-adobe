import { mountApp } from "@cachekit/ui";
import { createPproAdapter } from "./pproAdapter";
import { createUxpFs } from "./uxpFs";

declare const require: (name: string) => any;

function start() {
  const root = document.getElementById("root")!;
  try {
    const os = require("os");
    const platform = os.platform() === "win32" ? "win32" : "darwin";
    const home: string = os.homedir();
    const env = { platform, home } as const;
    mountApp(root, {
      adapter: createPproAdapter(env),
      fs: createUxpFs(platform),
      home,
      storage: window.localStorage,
    });
  } catch (e) {
    root.textContent = `CacheKit failed to start: ${e instanceof Error ? e.message : String(e)}`;
  }
}

start();
