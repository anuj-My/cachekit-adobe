# Plan: "CacheKit" — Premiere Pro & After Effects Utility Plugin

> Working name: **CacheKit**. Rename freely.

## 1. Goal

A single docked panel, available in both **Adobe Premiere Pro** and **Adobe After Effects**, that does three things in one click:

| # | Feature | Premiere Pro | After Effects |
|---|---------|--------------|---------------|
| 1 | **Clean cache** | Delete Media Cache files, the Media Cache database, peak files (`.pek`), conformed audio (`.cfa`) and, optionally, render preview files | Purge RAM (image, undo, snapshot caches) and delete the Disk Cache folder |
| 2 | **Adjustment layer** | Add an adjustment layer above the playhead on the top free video track. Bulk-select or delete all adjustment layers | Add an adjustment layer to the active comp. Bulk-select or delete all adjustment layers |
| 3 | **Text layer** | Add a text layer from a bundled Essential Graphics template (`.mogrt`). Bulk-select or delete all text layers | Add a text layer with a preset style. Bulk-select or delete all text layers |

> **Assumption to confirm:** "adjustment layer / text layer" means *quick-create* buttons, plus the option to *bulk-remove* them. If you only wanted one of those, cut the other in Phase 1.

### Non-goals (v1)
- Native C++ effects or renderers (the Adobe C++ SDK). They aren't needed for this feature set.
- Premiere Rush, Media Encoder, Audition.
- Cloud sync or user accounts.

---

## 2. Recommended Tech Stack

### Why it's not one stack
Adobe is partway through moving its extensibility platforms:

- **Premiere Pro** → **UXP** is the current, supported platform (it shipped in Premiere Pro 25.x). CEP and ExtendScript still work but are being phased out.
- **After Effects** → still runs on **CEP + ExtendScript** in practice. Track Adobe's AE UXP rollout. When it's stable, move AE over to the same UXP codebase.

So the plan is **one shared UI and core library, plus two thin host adapters.**

### Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Language | **TypeScript** | One language across the UI, core logic and build scripts. Typed host APIs catch errors early |
| UI | **Plain TypeScript DOM + esbuild** (v0.1). Switch to React + Vite if the UI grows | Works inside both a CEP panel (Chromium) and a UXP panel with zero framework quirks. The UI is small for now |
| UI styling | **Adobe Spectrum** (`@spectrum-web-components` / UXP `sp-*` widgets) | Looks native. Follows the host's light/dark theme |
| Scaffolding | Hand-rolled (manifests + esbuild). **Bolt UXP / Bolt CEP** (Hyper Brew) are still an option if we want their hot reload and packaging scripts | Fewer moving parts. Every file is ours and easy to read |
| Premiere host API | **UXP `premierepro` module** | Async, modern, supported |
| AE host API | **ExtendScript (ES3)** written in TS, compiled via `types-for-adobe` + Bolt CEP's JSX build | The only full AE DOM today |
| File system | UXP: `uxp.storage.localFileSystem` (`fullAccess` permission). CEP: Node.js `fs` (`--enable-nodejs`) | Needed to delete cache folders |
| Monorepo | **npm** + tsconfig path aliases (`@cachekit/core`, `@cachekit/ui`) | Shared `core` and `ui` packages for both hosts, with no workspace tooling needed |
| Testing | **Vitest** (core logic, path resolution, size calc), **Playwright** (UI in a browser with mocked host), manual smoke tests in the real apps | Host APIs can't run in CI |
| Lint/format | ESLint + Prettier | — |
| CI | GitHub Actions: lint, test, build, package `.ccx` / `.zxp` | — |
| Packaging | **`.ccx`** (UXP, built with UXP Developer Tool / CLI) and **`.zxp`** (CEP, signed with `ZXPSignCmd`) | Required formats for distribution |
| Distribution | **Adobe Creative Cloud Marketplace (Exchange)**. Optionally also aescripts.com or Gumroad for the ZXP | Exchange handles install and updates |
| Licensing (optional) | Exchange paid listing, or LemonSqueezy/Gumroad license keys checked once online | Keep it simple for v1 |

### Repo layout

```
cachekit/
├─ packages/
│  ├─ core/              # pure TS: types/IHostAdapter, path guard, cache paths, scan/delete, settings
│  └─ ui/                # shared panel UI (plain DOM) + styles.css
├─ apps/
│  ├─ premiere-uxp/      # UXP manifest v5 → .ccx
│  │  ├─ src/pproAdapter.ts  # IHostAdapter via premierepro UXP API
│  │  └─ src/uxpFs.ts        # IFileSystem via UXP fs
│  └─ ae-cep/            # CEP manifest → .zxp
│     ├─ src/aeAdapter.ts    # IHostAdapter via evalScript → ExtendScript
│     ├─ src/nodeFs.ts       # IFileSystem via Node fs
│     └─ static/jsx/host.jsx # ExtendScript (ES3)
├─ scripts/              # build.mjs (esbuild), install-cep.mjs
└─ plan.md
```

### The adapter contract (key design decision)

As implemented in `packages/core/src/types.ts`:

```ts
interface IHostAdapter {
  host: "premiere" | "aftereffects";
  displayName: string;
  canPurgeMemory: boolean;                             // AE: true, PPro: false
  cacheHint?: string; layersHint?: string;             // host-specific help text
  getCacheLocations(): Promise<CacheLocation[]>;       // OS defaults (+ PPro previews)
  purgeMemory(): Promise<void>;                        // AE: app.purge(ALL_CACHES)
  addAdjustmentLayer(opts: LayerOpts): Promise<void>;
  addTextLayer(opts: TextOpts): Promise<void>;
  countLayers(kind: "adjustment" | "text"): Promise<number>;
  removeLayers(kind: "adjustment" | "text"): Promise<{ removed: number; skipped: number }>;
}
```

Cache scanning and deletion live in `core` behind an `IFileSystem` interface (Node `fs` in CEP, UXP `fs` in Premiere, an in-memory FS in tests).

The UI and `core` only ever talk to `IHostAdapter`. That way, moving AE to UXP later means rewriting one file.

---

## 3. Feature Specs

### 3.1 Clean Cache

**Flow:** Scan → show sizes per category → user ticks categories → Confirm → Delete → report freed space.

**Cache locations to resolve** (always read the user's custom path from preferences first, then fall back to the OS default):

| Host | Item | Default Windows | Default macOS |
|------|------|-----------------|---------------|
| PPro / AE (shared) | Media Cache Files | `%APPDATA%\Adobe\Common\Media Cache Files` | `~/Library/Application Support/Adobe/Common/Media Cache Files` |
| PPro / AE (shared) | Media Cache DB | `%APPDATA%\Adobe\Common\Media Cache` | `~/Library/Application Support/Adobe/Common/Media Cache` |
| PPro | Peak / conformed audio | inside Media Cache Files (`*.pek`, `*.cfa`) | same |
| PPro | Preview render files | `<project folder>/Adobe Premiere Pro Video Previews` and `Audio Previews` | same |
| AE | Disk Cache | set in Prefs → Media & Disk Cache (read it from prefs) | same |
| AE | RAM caches | `app.purge(PurgeTarget.ALL_CACHES)` | same |

**Safety rules (non-negotiable):**
1. Never delete outside a resolved, allow-listed cache root. Check this with path normalization and an `isInside(root, target)` guard.
2. Skip locked or in-use files; don't fail the whole run.
3. Default to **"delete unused / older than N days"**. Make "delete everything" an explicit opt-in, with a warning that Premiere and AE will need to re-conform media.
4. Show a dry-run summary (file count + GB) before deleting.
5. Warn when the other Adobe app is running, since it shares the Media Cache.
6. Log every deletion to a local log file.

**Options:** age threshold, include previews (on/off), schedule a "clean on launch" reminder.

### 3.2 Adjustment Layer

- **AE:** `comp.layers.addSolid([1,1,1], "Adjustment", w, h, pa, dur)` then `layer.adjustmentLayer = true`. Match the comp size and duration, or the work area. Wrap it in `app.beginUndoGroup / endUndoGroup`.
- **Premiere:** creating a new adjustment-layer project item through the API is limited. Plan:
  1. **Spike first:** check whether the current UXP API exposes adjustment-layer creation.
  2. **Fallback:** ship a tiny `.prproj` (or `.mogrt`) that contains an adjustment layer, import it once into a "CacheKit" bin, then insert it on the top empty video track at the playhead with a configurable duration.
- **Bulk remove:** iterate the tracks and layers, match by type (AE: `layer.adjustmentLayer`; PPro: project item type or name tag), select or delete, and wrap it in one undo step.

### 3.3 Text Layer

- **AE:** `comp.layers.addText("Text")`. Apply a style preset (font, size, color, centered) from settings.
- **Premiere:** insert a bundled **`.mogrt`** with `sequence.importMGT(...)` (ExtendScript) or its UXP equivalent at the playhead. Expose its text field so the user can type the text directly in the panel.
- **Bulk remove:** AE matches `layer instanceof TextLayer`. PPro matches graphics clips (MOGRT / Essential Graphics components).

---

## 4. Phased Roadmap

| Phase | Duration | Deliverables |
|-------|----------|--------------|
| **0. Setup & spikes** | 1 week | Adobe Developer account, UXP Developer Tool, CEP debug mode (`PlayerDebugMode`), Bolt UXP + Bolt CEP scaffolds running "Hello panel" in both apps. **Spikes:** (a) PPro adjustment-layer creation, (b) reading cache paths from prefs in both apps, (c) UXP `fullAccess` folder deletion |
| **1. Core + Clean Cache** | 2 weeks | `core` package (path resolution, scan, size, safe-delete with guard), Vitest tests, shared React UI, cache feature working in both hosts |
| **2. Layers** | 1.5 weeks | Add and bulk-remove adjustment and text layers in both hosts, undo grouping, settings (durations, text style) |
| **3. Polish** | 1 week | Spectrum theming (light/dark sync), keyboard shortcuts, error toasts, logs, localization-ready strings, icons, onboarding tooltip |
| **4. QA** | 1 week | Test matrix (below), fix bugs, performance with 100 GB+ caches |
| **5. Package & ship** | 1 week | Signed `.ccx` and `.zxp`, Exchange listing (screenshots, description, privacy), landing page, docs |
| **6. Post-launch** | ongoing | Crash/feedback form, AE → UXP migration when Adobe's AE UXP is stable |

**Total: about 7–8 weeks for one developer.**

---

## 5. Test Matrix

| | Windows 11 | macOS (Apple Silicon) | macOS (Intel) |
|---|---|---|---|
| Premiere Pro (current + previous major) | ✅ | ✅ | ✅ |
| After Effects (current + previous major) | ✅ | ✅ | ✅ |

Scenarios: default cache paths, custom cache paths, paths with spaces or Unicode, network drive cache, files locked by an open project, both apps open at once, empty cache, huge cache (100k+ files), no active sequence or comp, undo after bulk delete.

---

## 6. Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Deleting the wrong folder | **Critical** (data loss) | Allow-list roots, `isInside` guard, dry run, confirmation, unit tests on path logic |
| PPro API can't create adjustment layers natively | Feature gap | Bundled template fallback (Phase 0 spike decides) |
| AE moves to UXP / CEP is deprecated | Rework | Adapter pattern keeps the change to one file |
| Deleting cache while in use corrupts the session | User annoyance | Default to "unused / older than N days" and warn when apps are open |
| Locale-dependent menu commands (`findMenuCommandId`) | Breaks in non-English AE | Prefer DOM APIs (`app.purge`) over menu-command IDs |
| Exchange review delays | Launch slip | Submit early, keep the ZXP as a direct-download fallback |

---

## 7. Dev Environment Checklist

- [ ] Node 20+ and pnpm
- [ ] Premiere Pro and After Effects (current versions)
- [ ] **UXP Developer Tool** (Creative Cloud app) for loading and debugging the Premiere plugin
- [ ] CEP debug mode enabled (`HKCU\Software\Adobe\CSXS.<ver>\PlayerDebugMode = 1` on Windows, `defaults write com.adobe.CSXS.<ver> PlayerDebugMode 1` on macOS)
- [ ] Chrome DevTools for CEP (`.debug` file / Bolt CEP handles this)
- [ ] `ZXPSignCmd` and a self-signed or commercial certificate
- [ ] Adobe Developer Console account for the Exchange listing
- [ ] VS Code with ESLint and Prettier, plus the ExtendScript Debugger extension

---

## 8. Definition of Done (v1)

- One-click cache clean shows the space freed and never touches files outside the cache roots.
- Adjustment and text layers can be added and bulk-removed, each as a single undo step, in both apps.
- Works on Windows and macOS, on the current and previous major versions of both apps.
- Signed packages are published on the Adobe Exchange.
