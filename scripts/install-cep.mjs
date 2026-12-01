// Copies dist/ae-cep into the user's CEP extensions folder for local testing.
// Unsigned panels only load with PlayerDebugMode enabled (see README).
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "dist", "ae-cep");
if (!existsSync(src)) {
  console.error("dist/ae-cep not found. Run `npm run build` first.");
  process.exit(1);
}

const base =
  platform() === "win32"
    ? join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "Adobe", "CEP", "extensions")
    : join(homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions");
const dest = join(base, "com.cachekit.ae");

mkdirSync(base, { recursive: true });
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
console.log(`Installed to ${dest}\nRestart After Effects, then open Window > Extensions > CacheKit.`);
