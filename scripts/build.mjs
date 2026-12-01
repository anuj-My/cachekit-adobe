// Builds both plugins into dist/<app>/ (ready to load in the host app).
//   node scripts/build.mjs          one-off build
//   node scripts/build.mjs --watch  rebuild on change
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const watch = process.argv.includes("--watch");

const apps = [
  // UXP resolves these at runtime via require(); don't bundle them.
  { name: "premiere-uxp", external: ["uxp", "premierepro", "fs", "os"] },
  // CEP uses window.cep_node.require at runtime, so nothing is external.
  { name: "ae-cep", external: [] },
];

for (const app of apps) {
  const out = join(root, "dist", app.name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // Static files: manifest, html, jsx, plus the shared stylesheet.
  const copyStatic = () => {
    cpSync(join(root, "apps", app.name, "static"), out, { recursive: true });
    cpSync(join(root, "packages", "ui", "src", "styles.css"), join(out, "styles.css"));
  };
  copyStatic();

  const options = {
    entryPoints: [join(root, "apps", app.name, "src", "main.ts")],
    outfile: join(out, "main.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2019",
    sourcemap: watch ? "inline" : false,
    external: app.external,
    tsconfig: join(root, "tsconfig.json"),
    logLevel: "info",
    plugins: [{ name: "copy-static", setup: (b) => b.onEnd(copyStatic) }],
  };

  if (watch) {
    const ctx = await esbuild.context(options);
    await ctx.watch();
  } else {
    await esbuild.build(options);
  }
  console.log(`✔ ${app.name} → dist/${app.name}`);
}

// Installer scripts and SETUP.txt go next to the panels, so dist/ is ready to zip and share.
cpSync(join(root, "installers"), join(root, "dist"), { recursive: true });
console.log("✔ installers → dist/");
