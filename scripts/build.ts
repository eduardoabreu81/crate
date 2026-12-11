// Builds the static site into dist/: bundles site/app.ts, copies the page, fonts and
// the catalog. `--watch` rebuilds on change. Used by GitHub Pages and the Live extension.
import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
const watch = process.argv.includes("--watch");

function copyStatic() {
  fs.mkdirSync(path.join(DIST, "fonts"), { recursive: true });
  fs.mkdirSync(path.join(DIST, "data"), { recursive: true });
  for (const f of ["index.html", "styles.css", "live.css", "favicon.svg"]) fs.copyFileSync(path.join(ROOT, "site", f), path.join(DIST, f));
  const fonts = [
    ["@fontsource/anton/files/anton-latin-400-normal.woff2"],
    ...["400", "500", "600", "700"].map((w) => [`@fontsource/archivo/files/archivo-latin-${w}-normal.woff2`]),
  ];
  for (const [rel] of fonts) fs.copyFileSync(path.join(ROOT, "node_modules", rel!), path.join(DIST, "fonts", path.basename(rel!)));
  const catalog = path.join(ROOT, "data", "catalog.json");
  if (fs.existsSync(catalog)) fs.copyFileSync(catalog, path.join(DIST, "data", "catalog.json"));
}

const options: esbuild.BuildOptions = {
  entryPoints: [path.join(ROOT, "site", "app.ts")],
  outfile: path.join(DIST, "app.js"),
  bundle: true,
  format: "iife",
  target: "es2021",
  minify: !watch,
  sourcemap: watch,
  logLevel: "info",
};

copyStatic();
if (watch) {
  const ctx = await esbuild.context({ ...options, plugins: [{ name: "static", setup: (b) => b.onEnd(copyStatic) }] });
  await ctx.watch();
} else {
  await esbuild.build(options);
}
