// Crate inside Live: a right-click action that opens the Crate chart in a Live dialog.
// The site ships inside the extension (./site), so it opens instantly and works offline;
// the page itself fetches the newest catalog when it can.
import * as path from "node:path";
import * as fs from "node:fs";
import { spawn } from "node:child_process";
import { initialize, type ActivationContext, type ContextMenuScope } from "@ableton-extensions/sdk";

/** file:// URL without the URL global, which the Extension Host does not provide. */
function fileUrl(p: string): string {
  const slashed = p.replace(/\\/g, "/");
  return "file://" + (slashed.startsWith("/") ? "" : "/") + encodeURI(slashed).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

const SCOPES: ContextMenuScope<"1.0.0">[] = ["AudioTrack", "MidiTrack", "ClipSlot", "AudioClip", "MidiClip", "Scene"];

interface DialogResult { action?: string; url?: string; kind?: string; name?: string; query?: string }

/** Child env without the sandbox flags Node passes down in NODE_OPTIONS (they would cripple Crate Helper). */
function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  return env;
}

/** Opens an https link in the default browser. Touches no files, so it stays inside the sandbox rules. */
function openInBrowser(url: string) {
  // https pages, or a crate://install link (handled by Crate Helper, which re-checks it).
  if (!/^https:\/\/[^\s"'<>]+$/.test(url) && !/^crate:\/\/install\?id=[\w%.:/-]+$/.test(url)) throw new Error(`refusing to open ${url}`);
  const child = process.platform === "win32"
    ? spawn("rundll32", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore", env: childEnv() })
    : spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { detached: true, stdio: "ignore", env: childEnv() });
  child.unref();
}

type Local = { f: string; n: string; a: string; v: string; r?: 1 };

/** When this Live session started loading extensions: the Extension Host starts with Live. */
const SESSION_START = Date.now() - process.uptime() * 1000;

/*
 * What is installed. Live does not let an installed extension read its Extensions folder
 * (Node permission model: own folder and storage only), so Crate Helper, which runs outside
 * Live, writes the list into Crate's storage folder and Crate reads it from there.
 */
function installedFile(storage: string | undefined): string | null {
  return storage ? path.join(storage, "installed.json") : null;
}

function readInstalled(file: string | null): Local[] {
  if (!file || !fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const list: unknown[] = Array.isArray(data?.extensions) ? data.extensions : [];
  return list
    .filter((x): x is Local => !!x && typeof (x as Local).f === "string")
    .map((x) => {
      const t = Number((x as { t?: unknown }).t) || 0;
      // Installed after this session began: on disk, but Live loads it only after a restart.
      const out: Local = { f: x.f.slice(0, 120), n: String(x.n ?? x.f).slice(0, 80), a: String(x.a ?? "").slice(0, 80), v: String(x.v ?? "").slice(0, 32) };
      if (t > SESSION_START) out.r = 1;
      return out;
    })
    .slice(0, 200);
}

/**
 * Live's look, for the page. Crate Helper writes the current theme's colours to theme.json (an
 * installed extension cannot read Live's preferences). Live's fonts sit beside the Extension
 * Host's node.exe (<Live>\Program\ExtensionHost\node.exe → <Live>\Resources\Fonts); the page
 * tries each candidate and falls back to a system font.
 */
function lookQuery(storage: string | undefined): string {
  let out = "";
  try {
    const file = storage ? path.join(storage, "theme.json") : null;
    if (file && fs.existsSync(file)) {
      const t = JSON.parse(fs.readFileSync(file, "utf8"));
      const colors = Object.entries((t?.colors ?? {}) as Record<string, unknown>)
        .filter(([k, v]) => /^[A-Za-z]{1,40}$/.test(k) && typeof v === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v))
        .slice(0, 60)
        .map(([k, v]) => `${k}:${(v as string).slice(1)}`);
      if (colors.length) out += `&theme=${encodeURIComponent(colors.join(","))}`;
    }
  } catch (e) { console.error("[crate] reading theme", e); }
  const fonts: string[] = [];
  let dir = path.dirname(process.execPath);
  for (let up = 0; up < 4; up++) {
    dir = path.dirname(dir);
    fonts.push(fileUrl(path.join(dir, "Resources", "Fonts")) + "/");
  }
  return `${out}&fonts=${encodeURIComponent(fonts.join("|"))}`;
}

/** Asks Crate Helper for a fresh list and waits briefly for it. Only once the Helper has written one. */
async function refreshInstalled(file: string | null): Promise<void> {
  if (!file || !fs.existsSync(file) || process.platform !== "win32") return;
  const before = fs.statSync(file).mtimeMs;
  spawn("rundll32", ["url.dll,FileProtocolHandler", "crate://refresh"], { detached: true, stdio: "ignore", env: childEnv() }).unref();
  const until = Date.now() + 2000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100));
    try { if (fs.statSync(file).mtimeMs > before) return; } catch { /* mid-rename */ }
  }
}

export function activate(activation: ActivationContext) {
  const ctx = initialize(activation, "1.0.0");
  // dist/extension.js → ../site/index.html, both in dev and once installed.
  const page = path.join(__dirname, "..", "site", "index.html");

  ctx.commands.registerCommand("crate.browse", () => {
    void (async () => {
      try {
        if (!fs.existsSync(page)) throw new Error(`Crate page missing at ${page}`);
        let query = "?live=1";
        let look = "";
        // The dialog can only answer by closing: links come back here, open in the
        // browser, and Crate reopens where the visitor was, with a short notice.
        for (let round = 0; round < 50; round++) {
          // Fresh every time Crate opens, so installs and removals made in Live's Settings show up too.
          let inst = "";
          try {
            const file = installedFile(ctx.environment.storageDirectory);
            if (round === 0) await refreshInstalled(file);
            inst = `&inst=${encodeURIComponent(JSON.stringify(readInstalled(file)))}`;
          } catch (e) { console.error("[crate] reading installed", e); }
          // After the refresh above, which also has Crate Helper rewrite theme.json.
          if (round === 0) look = lookQuery(ctx.environment.storageDirectory);
          const raw = await ctx.ui.showModalDialog(`${fileUrl(page)}${query}${inst}${look}`, 1280, 820);
          let res: DialogResult = {};
          try { res = JSON.parse(raw || "{}"); } catch { /* closed by the window button */ }
          if (res.action !== "open" || !res.url) return;
          openInBrowser(res.url);
          // Install: get out of the way so Crate Helper's confirmation is not hidden behind Live.
          if (res.kind === "install") return;
          // No URLSearchParams in the Extension Host: rebuild the query by hand.
          const kept = (res.query ?? "").replace(/^\?/, "").split("&")
            .filter((kv) => kv && !/^(live|notice|name|inst|theme|fonts)=/.test(kv));
          kept.push("live=1", `notice=${res.kind === "get" || res.kind === "install" ? res.kind : "out"}`);
          if (res.name) kept.push(`name=${encodeURIComponent(res.name.slice(0, 80))}`);
          query = `?${kept.join("&")}`;
        }
      } catch (e) {
        console.error("[crate]", e instanceof Error ? (e.stack ?? e.message) : e);
      }
    })();
  });

  for (const scope of SCOPES) void ctx.ui.registerContextMenuAction(scope, "Browse extensions…", "crate.browse");
}
