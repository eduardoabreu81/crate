// Installs an .ablx the way Live does: unzip into
// %LOCALAPPDATA%\Ableton\Extensions\<author-slug>.<name-slug>\ (verified on Live 12.4.25b3,
// Windows). Live picks the folder up after a restart.
import * as fs from "node:fs";
import * as path from "node:path";
import { readZip, type ZipEntry } from "./zip.js";
import { scan, type ScanFinding } from "./scan.js";

export interface Manifest { name: string; author: string; entry: string; version: string; minimumApiVersion?: string }

export interface Prepared {
  manifest: Manifest;
  entries: ZipEntry[];
  findings: ScanFinding[];
  folder: string;
  target: string;
  installedVersion: string | null;
}

const LOCAL = process.env.LOCALAPPDATA ?? path.join(process.env.USERPROFILE ?? "", "AppData", "Local");
export const EXTENSIONS_DIR = path.join(LOCAL, "Ableton", "Extensions");
export const CRATE_DIR = path.join(LOCAL, "Crate");
/** The Crate extension's own storage folder: the one place Live lets it read besides its install. */
export const CRATE_STORAGE = path.join(LOCAL, "Ableton", "Extensions Data", "eduardo-abreu.crate");

/** Lists installed extensions and writes them where the Crate extension can read them. */
export function writeInstalledList(): number {
  // t: when the folder was (re)created. Live and Crate Helper both replace the whole folder on
  // install, so a t later than the current Live session means "installed, not loaded yet".
  const list: { f: string; n: string; a: string; v: string; t: number }[] = [];
  if (fs.existsSync(EXTENSIONS_DIR)) {
    for (const d of fs.readdirSync(EXTENSIONS_DIR, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      try {
        const dir = path.join(EXTENSIONS_DIR, d.name);
        const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
        const st = fs.statSync(dir);
        list.push({ f: d.name, n: String(m.name ?? d.name).slice(0, 80), a: String(m.author ?? "").slice(0, 80), v: String(m.version ?? "").slice(0, 32), t: Math.round(Math.max(st.birthtimeMs, st.mtimeMs)) });
      } catch { /* not an extension folder */ }
    }
  }
  fs.mkdirSync(CRATE_STORAGE, { recursive: true });
  const file = path.join(CRATE_STORAGE, "installed.json");
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ updatedAt: new Date().toISOString(), extensions: list }));
  fs.renameSync(`${file}.tmp`, file);
  return list.length;
}

/** "Eduardo Abreu" → "eduardo-abreu", matching Live's folder names. */
export function slug(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
}

export function prepare(ablx: Buffer): Prepared {
  const entries = readZip(ablx);
  const mf = entries.find((e) => e.name === "manifest.json");
  if (!mf) throw new Error("This file has no manifest.json, so it is not a Live extension.");
  let manifest: Manifest;
  try {
    manifest = JSON.parse(mf.data.toString("utf8"));
  } catch {
    throw new Error("The extension's manifest.json is not valid JSON.");
  }
  for (const k of ["name", "author", "entry", "version"] as const) {
    if (typeof manifest[k] !== "string" || !manifest[k]) throw new Error(`The manifest is missing "${k}".`);
  }
  const folder = `${slug(manifest.author)}.${slug(manifest.name)}`;
  const target = path.join(EXTENSIONS_DIR, folder);
  let installedVersion: string | null = null;
  try {
    installedVersion = JSON.parse(fs.readFileSync(path.join(target, "manifest.json"), "utf8")).version ?? "unknown";
  } catch { /* not installed */ }
  return { manifest, entries, findings: scan(entries, manifest.entry), folder, target, installedVersion };
}

/** Writes the package; an existing install is moved to %LOCALAPPDATA%\Crate\backups first. */
export function commit(p: Prepared): { backup: string | null } {
  let backup: string | null = null;
  if (fs.existsSync(p.target)) {
    backup = path.join(CRATE_DIR, "backups", `${p.folder}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.cpSync(p.target, backup, { recursive: true });
    fs.rmSync(p.target, { recursive: true, force: true });
  }
  for (const e of p.entries) {
    const dest = path.join(p.target, ...e.name.split("/"));
    if (!dest.startsWith(p.target + path.sep)) throw new Error(`Refusing to write outside the extension folder: ${e.name}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.data);
  }
  return { backup };
}
