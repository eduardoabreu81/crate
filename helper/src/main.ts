// Crate Helper — installs Live extensions from crate:// links.
//
//   crate-helper.exe                      register the crate:// link handler (double-click)
//   crate-helper.exe --unregister         remove it
//   crate-helper.exe crate://install?id=gh:owner/repo
//   crate-helper.exe crate://refresh       list installed extensions for the Crate extension (silent)
//
// It never trusts the link: only extensions present in the Crate catalog can be
// installed, and the file always comes from the release URL the catalog records.
import * as fs from "node:fs";
import * as path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { commit, CRATE_DIR, CRATE_STORAGE, EXTENSIONS_DIR, prepare, writeInstalledList } from "./install.js";
import { writeTheme } from "./theme.js";
import * as ui from "./dialog.js";
import bundledCatalog from "../../data/catalog.json" with { type: "json" };

interface Asset { name: string; url: string; tag: string; size: number }
interface Ext { id: string; name: string; author: string; repo?: string; url: string; assets?: Asset[] }
interface Catalog { generatedAt: string; extensions: Ext[] }

// Launched from inside Live, Node hands the Extension Host's sandbox flags (--permission …) down
// through NODE_OPTIONS, and this executable would start sandboxed: unable to write anything, it
// died silently. Start again without them, once.
if ((process as unknown as { permission?: unknown }).permission && !process.env.CRATE_HELPER_RELAUNCHED) {
  const env: NodeJS.ProcessEnv = { ...process.env, CRATE_HELPER_RELAUNCHED: "1" };
  delete env.NODE_OPTIONS;
  const sea = !/node(\.exe)?$/i.test(path.basename(process.execPath));
  spawn(process.execPath, sea ? process.argv.slice(2) : process.argv.slice(1), { env, detached: true, stdio: "ignore", windowsHide: true }).unref();
  process.exit(0);
}

const TITLE = "Crate Helper";
const REMOTE = "https://raw.githubusercontent.com/eduardoabreu81/crate/main/data/catalog.json";
const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const QUIET = flag("--yes"); // tests: no dialogs, answer yes, print to stdout

function log(msg: string) {
  fs.mkdirSync(CRATE_DIR, { recursive: true });
  fs.appendFileSync(path.join(CRATE_DIR, "helper.log"), `${new Date().toISOString()} ${msg}\n`);
  if (QUIET) console.log(msg);
}
const say = { info: (t: string) => (QUIET ? log(t) : ui.info(TITLE, t)), fail: (t: string) => (QUIET ? log(`ERROR ${t}`) : ui.fail(TITLE, t)) };
const ask = (t: string) => (QUIET ? (log(t), true) : ui.confirm(TITLE, t, "Install", "Cancel"));

// ------------------------------------------------------------------ link handler

const exe = process.execPath;
const isSea = !/node(\.exe)?$/i.test(path.basename(exe));
const command = isSea ? `"${exe}" "%1"` : `"${exe}" "${path.resolve(process.argv[1] ?? "")}" "%1"`;

function reg(...a: string[]) {
  const r = spawnSync("reg.exe", a, { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`reg ${a.join(" ")} failed: ${r.stderr}`);
}
function register() {
  const key = "HKCU\\Software\\Classes\\crate";
  reg("add", key, "/ve", "/d", "URL:Crate Protocol", "/f");
  reg("add", key, "/v", "URL Protocol", "/d", "", "/f");
  reg("add", `${key}\\shell\\open\\command`, "/ve", "/d", command, "/f");
  log(`registered crate:// → ${command}`);
}
function unregister() {
  spawnSync("reg.exe", ["delete", "HKCU\\Software\\Classes\\crate", "/f"], { windowsHide: true });
  log("unregistered crate://");
}

// ------------------------------------------------------------------ install

async function loadCatalog(): Promise<Catalog> {
  const file = opt("--catalog");
  if (file) return JSON.parse(fs.readFileSync(file, "utf8"));
  try {
    const res = await fetch(REMOTE, { signal: AbortSignal.timeout(6000) });
    if (res.ok) return (await res.json()) as Catalog;
  } catch { /* offline or not published yet */ }
  return bundledCatalog as unknown as Catalog;
}

function trustedAsset(e: Ext): Asset | null {
  const a = e.assets?.[0];
  if (!a || !e.repo) return null;
  // Only the author's own GitHub release downloads, for the repo the catalog lists.
  const ok = a.url.toLowerCase().startsWith(`https://github.com/${e.repo.toLowerCase()}/releases/download/`) && a.name.toLowerCase().endsWith(".ablx");
  return ok ? a : null;
}

/** Never fails loudly: the Crate extension calls this every time it opens. */
function refresh() {
  // Live's theme first: the Crate extension stops waiting as soon as installed.json changes.
  try { log(`theme ${writeTheme(CRATE_STORAGE) ?? "not found"}`); }
  catch (e) { log(`ERROR reading Live's theme: ${e instanceof Error ? e.message : e}`); }
  try { log(`listed ${writeInstalledList()} installed extensions`); }
  catch (e) { log(`ERROR listing installed: ${e instanceof Error ? e.message : e}`); }
}

function actionOf(link: string): { url: URL; action: string } {
  let url: URL;
  try { url = new URL(link); } catch { throw new Error(`That is not a valid Crate link: ${link}`); }
  return { url, action: (url.hostname || url.pathname.replace(/^\/+/, "")).replace(/\/$/, "") };
}

async function install(link: string) {
  if (process.platform !== "win32") throw new Error("Crate Helper only supports Windows for now.");
  const { url, action } = actionOf(link);
  if (action !== "install") throw new Error(`Unknown Crate action "${action}".`);
  const id = url.searchParams.get("id");
  if (!id) throw new Error("The Crate link does not say which extension to install.");

  const catalog = await loadCatalog();
  const ext = catalog.extensions.find((e) => e.id === id);
  if (!ext) throw new Error(`"${id}" is not in the Crate catalog, so Crate Helper will not install it.`);
  const asset = trustedAsset(ext);
  if (!asset) throw new Error(`${ext.name} has no .ablx release on GitHub that Crate can install. Get it from ${ext.url}.`);

  log(`downloading ${asset.url}`);
  const res = await fetch(asset.url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Download failed (${res.status}) from ${asset.url}`);
  const file = Buffer.from(await res.arrayBuffer());
  const p = prepare(file);

  const findings = p.findings.length
    ? p.findings.map((f) => `  •  ${f.label}: ${f.detail}`).join("\n")
    : "  •  Nothing notable: no network, file, process or eval calls found.";
  const already = p.installedVersion
    ? p.installedVersion === p.manifest.version
      ? `\n${p.manifest.name} ${p.installedVersion} is already installed. Reinstall it?\n`
      : `\nThis replaces the installed version ${p.installedVersion} (a backup is kept).\n`
    : "";
  const question =
    `Install ${p.manifest.name} ${p.manifest.version} by ${p.manifest.author}?\n` +
    already +
    `\nFrom:  github.com/${ext.repo}  (release ${asset.tag})\nInto:  ${p.target}\n` +
    `\nWhat the code can do:\n${findings}\n` +
    `\nCrate looked for these patterns in the code; it did not review it. Only install extensions from developers you trust.`;
  if (!ask(question)) { log(`cancelled ${id}`); return; }

  const { backup } = commit(p);
  refresh(); // so Crate shows "Installed" next time it opens
  log(`installed ${p.manifest.name} ${p.manifest.version} → ${p.target}${backup ? ` (backup ${backup})` : ""}`);
  say.info(
    `${p.manifest.name} ${p.manifest.version} is installed.\n\nRestart Live to load it. ` +
      `Installed extensions only run while Developer Mode is off (Settings → Extensions).`,
  );
}

// ------------------------------------------------------------------ entry

async function main() {
  const link = args.find((a) => a.toLowerCase().startsWith("crate:"));
  if (flag("--unregister")) { unregister(); say.info("The crate:// link handler is removed."); return; }
  if (link && actionOf(link).action === "refresh") { refresh(); return; }
  if (link) { await install(link); return; }
  register();
  refresh();
  say.info(
    `Crate Helper is ready.\n\nThe Install buttons on the Crate chart (in the browser and inside Live) now open here.\n\n` +
      `Extensions go to:\n${EXTENSIONS_DIR}\n\nKeep this file where it is; if you move it, open it again.`,
  );
}

main().catch((e) => {
  log(`ERROR ${e instanceof Error ? e.stack ?? e.message : e}`);
  say.fail(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
