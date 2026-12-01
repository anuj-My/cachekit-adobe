# CacheKit

A free, open-source panel for **Adobe After Effects** and **Premiere Pro** that:

1. **Cleans cache.** It scans the Media Cache, Media Cache DB, Premiere preview files and any folders you add, shows the size of each, and safely deletes old files. In After Effects it can also purge RAM.
2. **Adds or removes adjustment layers** in one click.
3. **Adds or removes text layers** in one click.

> **Early version.** CacheKit has not been fully tested inside After Effects and Premiere yet. Try it on a test project first.

---

## Install (no coding needed)

1. Go to the [**Releases**](../../releases) page and download the latest `CacheKit-vX.Y.Z.zip`.
2. Unzip it. Keep all the files together.

### After Effects (2021 or newer)

**Mac**
1. Open **Terminal** (Cmd + Space, type "Terminal", press Enter).
2. Type `bash` and a space, drag `Install-Mac.command` into the Terminal window, then press **Enter**.
3. Quit After Effects (Cmd + Q), reopen it, then go to **Window → Extensions → CacheKit**.

**Windows**
1. Double-click `Install-Windows.bat`. If Windows shows a blue warning, click **More info → Run anyway**.
2. Restart After Effects, then go to **Window → Extensions → CacheKit**.

<details>
<summary>What the installer does / manual install</summary>

The installer:
- sets `PlayerDebugMode = 1` for CSXS versions 9–13, which lets After Effects load panels that aren't signed
- copies the `ae-cep` folder to the CEP extensions folder as `com.cachekit.ae`:
  - Mac: `~/Library/Application Support/Adobe/CEP/extensions/`
  - Windows: `%APPDATA%\Adobe\CEP\extensions\`
- on Mac, removes the "downloaded from the internet" flag

To do the same by hand:
- **Mac:** run `defaults write com.adobe.CSXS.12 PlayerDebugMode 1`, use the matching version number for your After Effects, and copy the folder.
- **Windows:** run `reg add HKCU\Software\Adobe\CSXS.12 /v PlayerDebugMode /t REG_SZ /d 1 /f` and copy the folder.
</details>

### Premiere Pro (25.6 or newer)

1. Install **UXP Developer Tool** from the Creative Cloud app (under *All apps*).
2. Open it, click **Add Plugin**, and pick `premiere-uxp/manifest.json` from the unzipped folder.
3. With Premiere open, click **Load**. Click **Load** again each time you restart Premiere.
4. In each Premiere project, create these once:
   - **File → New → Adjustment Layer**, renamed to `CacheKit Adjustment`
   - a text graphic in the Project panel named `CacheKit Text`

---

## How to use

**Cache tab**
- Set **"Only files older than N days"**. 0 means everything.
- Click **Scan** to see how big each cache folder is. To scan another folder, type its path and click **Add**.
- Tick the folders you want to clean, then click **Delete selected**. The first click shows how much will be deleted. Click it again to confirm.
- **Purge RAM** (After Effects only) clears AE's memory cache.

**Layers tab**
- **+ Adjustment layer** and **+ Text layer** add a layer.
- **Duration (s)** sets its length, and 0 means full length. Premiere doesn't use this setting yet.
- **Remove** next to a count deletes those layers.

### Safety

CacheKit only deletes files **inside** the cache folders it scanned. It refuses drive roots, your home folder, Documents, Desktop and system folders as cache folders. It never follows symlinks and skips files that are in use. Deleting always takes two clicks. The unit tests in `packages/core/test` cover these rules.

---

## Development

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run check      # typecheck + tests + build
npm run build      # → dist/ (both panels + installers, ready to zip)
npm run watch      # rebuild on save
npm run install:ae # copy dist/ae-cep into your CEP extensions folder
```

To debug the After Effects panel, open `http://localhost:8088` in Chrome while the panel is open.

### Project layout

```
packages/core      Pure TS: cache paths, safety guard, scan/delete, settings (unit-tested)
packages/ui        Shared panel UI (plain DOM, works in CEP + UXP) + styles.css
apps/ae-cep        After Effects: CEP manifest, ExtendScript (jsx/host.jsx), Node fs adapter
apps/premiere-uxp  Premiere Pro: UXP manifest v5, premierepro API adapter, UXP fs adapter
installers/        Install-Mac.command, Install-Windows.bat, SETUP.txt (copied into dist/)
scripts/           build.mjs (esbuild → dist/), install-cep.mjs
```

See [plan.md](plan.md) for the roadmap.

### Making a release

1. Bump `version` in `package.json` and in both manifests.
2. Run `npm run check`.
3. Zip the **contents** of `dist/` as `CacheKit-vX.Y.Z.zip`.
4. On GitHub, go to **Releases → Draft a new release**, create a tag such as `v0.1.0`, attach the zip and publish.

### Status

- [x] Core logic + 15 unit tests
- [x] Both plugins typecheck and build
- [ ] After Effects: test every button inside the app
- [ ] Premiere: verify the UXP timeline calls in `apps/premiere-uxp/src/pproAdapter.ts`
- [ ] Premiere: apply the layer duration setting
- [ ] Signed packages (`.zxp` / `.ccx`)

Contributions and bug reports are welcome. Please open an issue.

## License

[MIT](LICENSE)
