// Builds the Crate extension: bundles src/extension.ts and copies the built site
// (../dist) into ./site with the catalog embedded as a script, because a page opened
// from file:// inside Live's webview cannot fetch local JSON.
import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";
import { execSync } from "node:child_process";

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, "..");
const production = process.argv.includes("--production");
const manifest = JSON.parse(fs.readFileSync(path.join(HERE, "manifest.json"), "utf8"));

execSync("npm run build", { cwd: ROOT, stdio: "inherit" });

const site = path.join(HERE, "site");
fs.rmSync(site, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "dist"), site, { recursive: true });
const catalog = fs.readFileSync(path.join(site, "data", "catalog.json"), "utf8");
fs.writeFileSync(path.join(site, "data", "catalog.js"), `window.CRATE_CATALOG=${catalog.trim()};\n`);
fs.rmSync(path.join(site, "data", "catalog.json"));
const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
fs.writeFileSync(path.join(site, "index.html"), html.replace('<script src="app.js" defer></script>', '<script src="data/catalog.js"></script>\n  <script src="app.js" defer></script>'));

await esbuild.build({
  entryPoints: [path.join(HERE, "src", "extension.ts")],
  outfile: path.join(HERE, manifest.entry),
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  minify: production,
  sourcemap: !production,
  logLevel: "info",
});
