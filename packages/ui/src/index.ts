import {
  type CacheLocation,
  type IFileSystem,
  type IHostAdapter,
  type ScanResult,
  type Settings,
  customLocation,
  deleteScanned,
  formatBytes,
  loadSettings,
  saveSettings,
  scanLocation,
} from "@cachekit/core";
import { busyButton, clear, confirmButton, h } from "./dom";

export interface MountOptions {
  adapter: IHostAdapter;
  fs: IFileSystem;
  home: string;
  storage?: Storage;
}

export function mountApp(root: HTMLElement, opts: MountOptions): void {
  const { adapter, fs, home } = opts;
  const settings: Settings = loadSettings(opts.storage);
  const persist = () => saveSettings(opts.storage, settings);

  let scans: ScanResult[] = [];
  const selected = new Set<string>();

  // ---------- shell ----------
  const status = h("div", { class: "status" }, "Ready.");
  const setStatus = (msg: string, kind: "info" | "ok" | "error" = "info") => {
    status.textContent = msg;
    status.className = `status ${kind}`;
  };
  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setStatus(errMsg(e), "error");
    }
  };

  const cacheTab = h("div", { class: "tab" });
  const layersTab = h("div", { class: "tab hidden" });
  const tabBtnCache = h("button", { class: "tabbtn active" }, "Cache");
  const tabBtnLayers = h("button", { class: "tabbtn" }, "Layers");
  const showTab = (which: "cache" | "layers") => {
    cacheTab.classList.toggle("hidden", which !== "cache");
    layersTab.classList.toggle("hidden", which !== "layers");
    tabBtnCache.classList.toggle("active", which === "cache");
    tabBtnLayers.classList.toggle("active", which === "layers");
    if (which === "layers") void run(refreshCounts);
  };
  tabBtnCache.addEventListener("click", () => showTab("cache"));
  tabBtnLayers.addEventListener("click", () => showTab("layers"));

  clear(root);
  root.appendChild(
    h(
      "div",
      { class: "app" },
      h("div", { class: "header" }, h("span", { class: "title" }, "CacheKit"), h("span", { class: "host" }, adapter.displayName)),
      h("div", { class: "tabs" }, tabBtnCache, tabBtnLayers),
      cacheTab,
      layersTab,
      status,
    ),
  );

  // ---------- Cache tab ----------
  const ageInput = h("input", { type: "number", min: 0, value: settings.olderThanDays, class: "num" });
  ageInput.addEventListener("change", () => {
    settings.olderThanDays = Math.max(0, Math.floor(Number(ageInput.value) || 0));
    ageInput.value = String(settings.olderThanDays);
    persist();
    scans = [];
    renderList();
  });

  const list = h("div", { class: "list" });
  const totalLabel = h("span", { class: "total" }, "");

  const customInput = h("input", { type: "text", placeholder: "Add a cache folder path…", class: "grow" });
  const addCustom = h("button", {}, "Add");
  addCustom.addEventListener("click", () => {
    const p = customInput.value.trim();
    if (!p) return;
    if (!settings.customPaths.includes(p)) settings.customPaths.push(p);
    customInput.value = "";
    persist();
    void run(scanAll);
  });

  const deleteBtn = confirmButton(
    "Delete selected",
    () => `Click again to delete ${formatBytes(selectedBytes())}`,
    () => run(deleteSelected),
  );

  cacheTab.appendChild(
    h(
      "div",
      { class: "section" },
      h("div", { class: "row" }, h("label", {}, "Only files older than"), ageInput, h("label", {}, "days")),
      h("div", { class: "hint" }, "0 = delete everything. Close projects you are not using first. Shared caches are rebuilt automatically."),
      h("div", { class: "row" }, busyButton("Scan", () => run(scanAll), "primary"), totalLabel),
      list,
      adapter.cacheHint ? h("div", { class: "hint" }, adapter.cacheHint) : null,
      h("div", { class: "row" }, customInput, addCustom),
      h(
        "div",
        { class: "row" },
        deleteBtn,
        adapter.canPurgeMemory
          ? busyButton("Purge RAM", () =>
              run(async () => {
                await adapter.purgeMemory();
                setStatus("RAM caches purged.", "ok");
              }),
            )
          : null,
      ),
    ),
  );

  async function locations(): Promise<CacheLocation[]> {
    const base = await adapter.getCacheLocations();
    const custom = settings.customPaths.map((p, i) => customLocation(p, i));
    const seen = new Set<string>();
    return [...base, ...custom].filter((l) => {
      const k = fs.caseInsensitive ? l.path.toLowerCase() : l.path;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  async function scanAll(): Promise<void> {
    setStatus("Scanning…");
    const locs = await locations();
    const now = Date.now();
    scans = [];
    for (const loc of locs) {
      setStatus(`Scanning ${loc.label}…`);
      scans.push(await scanLocation(fs, loc, { olderThanDays: settings.olderThanDays, now }, home));
    }
    selected.clear();
    for (const s of scans) if (s.exists && s.safe && s.files.length) selected.add(s.location.id);
    renderList();
    const total = scans.reduce((a, s) => a + s.totalBytes, 0);
    setStatus(`Scan complete: ${formatBytes(total)} can be freed.`, "ok");
  }

  function selectedBytes(): number {
    return scans.filter((s) => selected.has(s.location.id)).reduce((a, s) => a + s.totalBytes, 0);
  }

  async function deleteSelected(): Promise<void> {
    const targets = scans.filter((s) => selected.has(s.location.id));
    if (!targets.length) {
      setStatus("Nothing selected. Run a scan first.", "error");
      return;
    }
    let freed = 0;
    let deleted = 0;
    let skipped = 0;
    for (const s of targets) {
      const r = await deleteScanned(fs, s, home, (done, total) =>
        setStatus(`Deleting ${s.location.label}: ${done}/${total}…`),
      );
      freed += r.freedBytes;
      deleted += r.deletedFiles;
      skipped += r.skipped;
    }
    await scanAll();
    setStatus(
      `Freed ${formatBytes(freed)} (${deleted} files).` + (skipped ? ` ${skipped} files were in use and skipped.` : ""),
      "ok",
    );
  }

  function renderList(): void {
    clear(list);
    if (!scans.length) {
      list.appendChild(h("div", { class: "empty" }, "Click Scan to measure the cache folders."));
      totalLabel.textContent = "";
      return;
    }
    for (const s of scans) {
      const loc = s.location;
      const cb = h("input", { type: "checkbox", checked: selected.has(loc.id) });
      cb.disabled = !s.exists || !s.safe || !s.files.length;
      cb.addEventListener("change", () => {
        if (cb.checked) selected.add(loc.id);
        else selected.delete(loc.id);
        updateTotal();
      });
      const size = !s.safe ? "blocked" : !s.exists ? "not found" : `${formatBytes(s.totalBytes)} · ${s.files.length} files`;
      const removeCustom =
        loc.kind === "custom"
          ? (() => {
              const b = h("button", { class: "icon", title: "Remove folder" }, "×");
              b.addEventListener("click", () => {
                settings.customPaths = settings.customPaths.filter((p) => p !== loc.path);
                persist();
                scans = scans.filter((x) => x !== s);
                selected.delete(loc.id);
                renderList();
              });
              return b;
            })()
          : null;
      list.appendChild(
        h(
          "div",
          { class: "item" },
          h("div", { class: "row" }, cb, h("span", { class: "label grow" }, loc.label), h("span", { class: "size" }, size), removeCustom),
          h("div", { class: "path", title: loc.hint || "" }, loc.path),
          s.errors.length && !s.safe ? h("div", { class: "warn" }, s.errors[0]) : null,
        ),
      );
    }
    updateTotal();
  }

  function updateTotal(): void {
    totalLabel.textContent = scans.length ? `Selected: ${formatBytes(selectedBytes())}` : "";
  }

  renderList();

  // ---------- Layers tab ----------
  const durInput = h("input", { type: "number", min: 0, value: settings.layerDurationSeconds, class: "num" });
  durInput.addEventListener("change", () => {
    settings.layerDurationSeconds = Math.max(0, Number(durInput.value) || 0);
    persist();
  });
  const textInput = h("input", { type: "text", value: settings.defaultText, class: "grow" });
  textInput.addEventListener("change", () => {
    settings.defaultText = textInput.value;
    persist();
  });

  const adjCount = h("span", { class: "size" }, "–");
  const textCount = h("span", { class: "size" }, "–");

  async function refreshCounts(): Promise<void> {
    const [a, t] = await Promise.all([adapter.countLayers("adjustment"), adapter.countLayers("text")]);
    adjCount.textContent = String(a);
    textCount.textContent = String(t);
  }

  const removeBtn = (kind: "adjustment" | "text", label: string) =>
    confirmButton("Remove all", () => "Click again to remove", () =>
      run(async () => {
        const r = await adapter.removeLayers(kind);
        await refreshCounts();
        setStatus(`Removed ${r.removed} ${label}.` + (r.skipped ? ` ${r.skipped} locked/skipped.` : ""), "ok");
      }),
    );

  layersTab.appendChild(
    h(
      "div",
      { class: "section" },
      h("div", { class: "row" }, h("label", {}, "Duration (s)"), durInput, h("span", { class: "hint" }, "0 = full length")),
      h("div", { class: "row" }, h("label", {}, "Text"), textInput),
      h(
        "div",
        { class: "row" },
        busyButton(
          "+ Adjustment layer",
          () =>
            run(async () => {
              await adapter.addAdjustmentLayer({ durationSeconds: settings.layerDurationSeconds });
              await refreshCounts();
              setStatus("Adjustment layer added.", "ok");
            }),
          "primary",
        ),
        busyButton(
          "+ Text layer",
          () =>
            run(async () => {
              await adapter.addTextLayer({ durationSeconds: settings.layerDurationSeconds, text: settings.defaultText });
              await refreshCounts();
              setStatus("Text layer added.", "ok");
            }),
          "primary",
        ),
      ),
      h("div", { class: "item" }, h("div", { class: "row" }, h("span", { class: "label grow" }, "Adjustment layers"), adjCount, removeBtn("adjustment", "adjustment layers"))),
      h("div", { class: "item" }, h("div", { class: "row" }, h("span", { class: "label grow" }, "Text layers"), textCount, removeBtn("text", "text layers"))),
      h("div", { class: "row" }, busyButton("Refresh counts", () => run(refreshCounts))),
      adapter.layersHint ? h("div", { class: "hint" }, adapter.layersHint) : null,
    ),
  );
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}
