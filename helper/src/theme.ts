// Live's current theme, so Crate (inside Live) and Crate Helper's own windows look like Live.
//
// Live keeps the chosen theme's file name ("Default Dark Cool High") as a UTF-16 string in its
// binary Preferences.cfg, and the colours in Resources/Themes/<name>.ask (XML). Rather than
// decode Preferences.cfg, look for each installed theme's name in it, length-prefixed the way
// Live writes strings. Verified on Live 12.4.25b3 (Windows). Live writes its preferences when
// it quits, so a theme changed in this session shows up after the next restart.
import * as fs from "node:fs";
import * as path from "node:path";

/** The theme colours Crate uses; everything else in the .ask file is left out. */
export const THEME_KEYS = [
  "Desktop", "SurfaceBackground", "SurfaceArea", "SurfaceHighlight", "DetailViewBackground",
  "ControlBackground", "ControlForeground", "ControlTextBack", "ControlContrastFrame", "ControlSelectionFrame",
  "ControlFillHandle", "TextDisabled", "ChosenDefault", "ControlOnForeground", "Alert", "ChosenPlay",
  "SelectionBackground", "SelectionForeground", "StandbySelectionBackground", "StandbySelectionForeground",
  "TreeColumnHeadBackground", "TreeColumnHeadForeground", "BrowserTagBackground", "ScrollbarInnerHandle",
  "ViewCheckControlEnabledOn", "ViewCheckControlEnabledOff", "SearchIndication",
] as const;

export interface LiveTheme {
  name: string;
  colors: Partial<Record<(typeof THEME_KEYS)[number], string>>;
  /** Live's Resources/Fonts folder, when found (Ableton Sans). */
  fonts?: string;
}

const APPDATA = process.env.APPDATA ?? path.join(process.env.USERPROFILE ?? "", "AppData", "Roaming");
const PROGRAMDATA = process.env.ProgramData ?? "C:\\ProgramData";

function dirs(parent: string, filter: (name: string) => boolean): string[] {
  try {
    return fs.readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory() && filter(d.name)).map((d) => path.join(parent, d.name));
  } catch { return []; }
}

/** The most recently written Live preferences: the Live version used last. */
function latestPreferences(): string | null {
  const files = dirs(path.join(APPDATA, "Ableton"), (n) => /^Live \d/.test(n))
    .map((d) => path.join(d, "Preferences", "Preferences.cfg"))
    .filter((f) => fs.existsSync(f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] ?? null;
}

/** Live installs' Resources folders, newest first. */
function resourceDirs(): string[] {
  return dirs(path.join(PROGRAMDATA, "Ableton"), (n) => /^Live \d/.test(n))
    .map((d) => path.join(d, "Resources"))
    .filter((r) => fs.existsSync(path.join(r, "Themes")))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}

/** Top-level colours of a .ask file (nested blocks, like the meter gradients, are skipped by key). */
export function parseAsk(xml: string): LiveTheme["colors"] {
  const colors: LiveTheme["colors"] = {};
  const wanted = new Set<string>(THEME_KEYS);
  for (const m of xml.matchAll(/<(\w+) Value="(#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?)"\s*\/>/g)) {
    const k = m[1]!;
    if (wanted.has(k) && !(k in colors)) colors[k as keyof LiveTheme["colors"]] = m[2]!.toLowerCase();
  }
  return colors;
}

/** How Live stores a string in Preferences.cfg: a 32-bit character count, then UTF-16LE. */
function stored(name: string): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(name.length);
  return Buffer.concat([len, Buffer.from(name, "utf16le")]);
}

let cached: LiveTheme | null | undefined;

/** The theme Live last used, or null when it cannot be told (Live not installed in the usual place). */
export function liveTheme(): LiveTheme | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const resources = resourceDirs();
    if (!resources.length) return null;
    const themes = new Map<string, string>(); // name → .ask path; the newest Live wins
    for (const r of [...resources].reverse()) {
      for (const f of fs.readdirSync(path.join(r, "Themes"))) if (f.toLowerCase().endsWith(".ask")) themes.set(f.slice(0, -4), path.join(r, "Themes", f));
    }
    const prefsFile = latestPreferences();
    const prefs = prefsFile ? fs.readFileSync(prefsFile) : null;
    // Longest names first, so "… High" is not mistaken for a shorter name it contains.
    const names = [...themes.keys()].sort((a, b) => b.length - a.length);
    const name = (prefs && names.find((n) => prefs.includes(stored(n)))) || "Default Dark Neutral Medium";
    const ask = themes.get(name);
    if (!ask) return null;
    const fonts = resources.map((r) => path.join(r, "Fonts")).find((f) => fs.existsSync(path.join(f, "AbletonSansSmall-Regular.ttf")));
    cached = { name, colors: parseAsk(fs.readFileSync(ask, "utf8")), ...(fonts ? { fonts } : {}) };
  } catch { cached = null; }
  return cached;
}

/** Writes the theme where the Crate extension can read it (its storage folder). */
export function writeTheme(storage: string): string | null {
  const t = liveTheme();
  if (!t) return null;
  fs.mkdirSync(storage, { recursive: true });
  const file = path.join(storage, "theme.json");
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ name: t.name, colors: t.colors }));
  fs.renameSync(`${file}.tmp`, file);
  return t.name;
}
