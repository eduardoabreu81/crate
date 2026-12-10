// Bundles the helper and turns it into one self-contained Windows executable
// (Node single-executable application): no Node install needed on the user's machine.
import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

const HERE = import.meta.dirname;
const OUT = path.join(HERE, "dist");
fs.mkdirSync(OUT, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(HERE, "src", "main.ts")],
  outfile: path.join(OUT, "helper.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  minify: true,
  logLevel: "info",
});
if (process.argv.includes("--js-only")) process.exit(0);

fs.writeFileSync(path.join(OUT, "sea-config.json"), JSON.stringify({
  main: path.join(OUT, "helper.cjs"),
  output: path.join(OUT, "sea-prep.blob"),
  disableExperimentalSEAWarning: true,
  useCodeCache: false,
}));
execFileSync(process.execPath, ["--experimental-sea-config", path.join(OUT, "sea-config.json")], { stdio: "inherit" });
const exe = path.join(OUT, "crate-helper.exe");
fs.copyFileSync(process.execPath, exe);
execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", [
  "--yes", "postject", exe, "NODE_SEA_BLOB", path.join(OUT, "sea-prep.blob"),
  "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
], { stdio: "inherit", shell: true });
console.log(`built ${exe} (${(fs.statSync(exe).size / 1e6).toFixed(1)} MB)`);
