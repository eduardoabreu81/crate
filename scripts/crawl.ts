// Crawls GitHub for Ableton Live extensions and merges hand-recorded seeds.
// Usage: GITHUB_TOKEN=... npm run crawl   (falls back to `gh auth token` locally)
//
// Discovery signature: a package.json that depends on the Extensions SDK. Every
// extension scaffolded with Ableton's create-extension tool carries it.

import * as fs from "node:fs";
import * as path from "node:path";
import { execSync } from "node:child_process";
import { inferCategories, type Catalog, type Download, type Extension } from "./catalog.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");
const HISTORY = path.join(DATA, "history");

const QUERIES = [
  '"@ableton-extensions/sdk" filename:package.json',
  '"@ableton/extensions-sdk" filename:package.json', // package name used by the SDK upgrade guide
];

/** Repos that are tooling or SDK mirrors, not installable extensions. */
const EXCLUDE = new Set<string>([]);

function token(): string {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execSync("gh auth token", { encoding: "utf8" }).trim();
  } catch {
    throw new Error("Set GITHUB_TOKEN (code search needs an authenticated token).");
  }
}
const TOKEN = token();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with retries on network errors (they happen on long crawls). */
async function fetchRetry(url: string, init: RequestInit = {}, tries = 5): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      if (i >= tries - 1) throw e;
      await sleep(1000 * 2 ** i);
    }
  }
}

async function gh<T>(url: string, accept = "application/vnd.github+json"): Promise<T | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchRetry(url.startsWith("http") ? url : `https://api.github.com/${url}`, {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: accept, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "crate-index" },
    });
    if (res.status === 404) return null;
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
      const wait = Math.min(65_000, Math.max(5_000, reset - Date.now()));
      console.warn(`rate limited on ${url}, waiting ${Math.round(wait / 1000)}s`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return (await res.json()) as T;
  }
  throw new Error(`gave up on ${url}`);
}

async function raw(repo: string, ref: string, file: string): Promise<string | null> {
  const res = await fetchRetry(`https://raw.githubusercontent.com/${repo}/${ref}/${file}`, { headers: { "User-Agent": "crate-index" } });
  return res.ok ? res.text() : null;
}

interface CodeHit { path: string; repository: { full_name: string; fork: boolean } }

async function discover(): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>(); // repo -> package.json paths
  for (const q of QUERIES) {
    for (let page = 1; page <= 10; page++) {
      const r = await gh<{ items: CodeHit[]; total_count: number }>(
        `search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`,
      );
      if (!r) break;
      for (const it of r.items) {
        const name = it.repository.full_name;
        if (EXCLUDE.has(name)) continue;
        if (it.path.includes("node_modules/")) continue;
        found.set(name, [...(found.get(name) ?? []), it.path]);
      }
      if (r.items.length < 100) break;
      await new Promise((res) => setTimeout(res, 2500)); // code search: 10 req/min
    }
  }
  return found;
}

interface RepoMeta {
  full_name: string; name: string; description: string | null; html_url: string; homepage: string | null;
  stargazers_count: number; pushed_at: string; created_at: string; archived: boolean; fork: boolean;
  default_branch: string; topics?: string[]; license: { spdx_id: string } | null; owner: { login: string };
}
interface Release { tag_name: string; published_at: string; draft: boolean; assets: { name: string; browser_download_url: string; size: number; download_count: number }[] }

const OPEN = (spdx: string | null | undefined) => !!spdx && spdx !== "NOASSERTION";

const ACRONYMS = new Set(["yt", "bbc", "midi", "ai", "mcp", "vst", "vst3", "osc", "bpm", "cc", "dj", "fx", "ui", "xo", "cdp", "uvr"]);
const titleCase = (s: string) =>
  s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().split(" ")
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");

/** "ableton-sheet-music-extension" → "Sheet Music"; keeps the full title when stripping leaves too little. */
function prettyName(slug: string): string {
  const stripped = titleCase(slug.replace(/[-_]+/g, " ").replace(/\b(ableton|live|extension|extensions|for|sdk)\b/gi, " "));
  return stripped.length >= 4 ? stripped : titleCase(slug);
}

/** Manifest names are the author's choice; only slug-like ones ("yt-ableton") get prettified. */
function displayName(name: string): string {
  return /^[a-z0-9]+([-_][a-z0-9]+)*$/.test(name) && name.length > 3 ? prettyName(name) : name;
}

async function crawlRepo(repo: string, pkgPaths: string[]): Promise<Extension | null> {
  const meta = await gh<RepoMeta>(`repos/${repo}`);
  if (!meta) return null;
  const releases = (await gh<Release[]>(`repos/${repo}/releases?per_page=30`)) ?? [];
  const assets: Download[] = releases
    .filter((r) => !r.draft)
    .flatMap((r) =>
      r.assets
        .filter((a) => a.name.toLowerCase().endsWith(".ablx"))
        .map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size, downloads: a.download_count, tag: r.tag_name, publishedAt: r.published_at })),
    );
  if (meta.fork && !assets.length) return null; // forks only count when they ship their own builds

  // Manifests sit next to package.json; their names are the real extension names.
  const manifests: { name?: string; author?: string; version?: string }[] = [];
  for (const p of [...new Set(pkgPaths)].slice(0, 12)) {
    const dir = path.posix.dirname(p);
    const txt = await raw(repo, meta.default_branch, `${dir === "." ? "" : dir + "/"}manifest.json`);
    if (!txt) continue;
    try {
      const m = JSON.parse(txt);
      if (m && typeof m === "object" && "entry" in m) manifests.push(m);
    } catch { /* not a manifest */ }
  }
  if (!manifests.length && !assets.length) return null; // SDK in deps but no extension shipped (tools, libraries)

  const primary = manifests[0];
  const names = [...new Set(manifests.map((m) => m.name).filter(Boolean) as string[])];
  const name = names.length === 1 ? displayName(names[0]!) : prettyName(meta.name);
  const latest = assets.slice().sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
  const text = [meta.name, meta.description ?? "", names.join(" "), (meta.topics ?? []).join(" ")].join(" ");

  return {
    id: `gh:${repo}`,
    name,
    author: primary?.author || meta.owner.login,
    description: meta.description?.trim() || "",
    source: "github",
    getUrl: latest?.url ?? null,
    url: meta.html_url,
    repo,
    stars: meta.stargazers_count,
    downloads: assets.reduce((s, a) => s + a.downloads, 0),
    license: meta.license?.spdx_id ?? null,
    openSource: OPEN(meta.license?.spdx_id),
    price: "free",
    categories: inferCategories(text),
    updatedAt: meta.pushed_at,
    createdAt: meta.created_at,
    latestVersion: latest?.tag ?? primary?.version,
    assets: assets.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 5),
    collection: names.length > 1 ? names : undefined,
    pkgPaths: [...new Set(pkgPaths)],
    archived: meta.archived || undefined,
    image: `https://opengraph.githubassets.com/1/${repo}`,
    topics: meta.topics?.length ? meta.topics : undefined,
  };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  }));
  return out;
}

function loadSeeds(): Extension[] {
  const file = path.join(DATA, "seeds.json");
  if (!fs.existsSync(file)) return [];
  const seeds = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Extension>[];
  return seeds.map((s) => ({
    openSource: false,
    source: "web",
    price: "unknown",
    getUrl: s.url ?? null,
    description: "",
    ...s,
    categories: s.categories?.length ? s.categories : inferCategories(`${s.name} ${s.description}`),
  })) as Extension[];
}

/** Attach 7-day download growth from the oldest snapshot at least 7 days old. */
function attachTrends(exts: Extension[], today: string): string | null {
  if (!fs.existsSync(HISTORY)) return null;
  const cutoff = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10);
  const snap = fs.readdirSync(HISTORY).filter((f) => f.endsWith(".json") && f.slice(0, 10) <= cutoff).sort().at(-1);
  if (!snap) return null;
  const old = JSON.parse(fs.readFileSync(path.join(HISTORY, snap), "utf8")) as Record<string, number>;
  for (const e of exts) if (e.downloads !== undefined && old[e.id] !== undefined) e.trend7d = e.downloads - old[e.id]!;
  return snap.slice(0, 10);
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  console.log("discovering…");
  const found = await discover();
  console.log(`${found.size} candidate repos from search`);
  // Code search is not deterministic: re-check every repo seen before (data/known.json)
  // even when today's search missed it. A repo only leaves when it is gone or ships nothing.
  const knownFile = path.join(DATA, "known.json");
  const known: Record<string, string[]> = fs.existsSync(knownFile) ? JSON.parse(fs.readFileSync(knownFile, "utf8")) : {};
  let added = 0;
  for (const [repo, paths] of Object.entries(known)) {
    if (found.has(repo)) continue;
    found.set(repo, paths);
    added++;
  }
  console.log(`${added} known repos re-checked although search missed them`);
  const prevFile = path.join(DATA, "catalog.json");
  const previous = new Map<string, Extension>();
  if (fs.existsSync(prevFile)) {
    for (const e of (JSON.parse(fs.readFileSync(prevFile, "utf8")) as Catalog).extensions) if (e.repo) previous.set(e.repo, e);
  }
  const crawled = (await pool([...found], 4, ([repo, paths]) => crawlRepo(repo, paths).catch((e) => {
    const kept = previous.get(repo);
    console.warn(`${kept ? "kept previous entry for" : "skip"} ${repo}: ${e.message}`);
    return kept ?? null;
  }))).filter((e): e is Extension => !!e);

  const nextKnown: Record<string, string[]> = {};
  for (const e of crawled) if (e.repo) nextKnown[e.repo] = e.pkgPaths ?? ["package.json"];
  fs.writeFileSync(knownFile, JSON.stringify(Object.fromEntries(Object.entries(nextKnown).sort()), null, 1) + "\n");

  const seeds = loadSeeds();
  const ghRepos = new Set(crawled.map((e) => e.repo?.toLowerCase()));
  const extensions = [...crawled, ...seeds.filter((s) => !s.repo || !ghRepos.has(s.repo.toLowerCase()))];
  const trendSince = attachTrends(extensions, today);
  extensions.sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0) || (b.stars ?? 0) - (a.stars ?? 0));

  const catalog: Catalog = {
    generatedAt: new Date().toISOString(),
    sources: { github: crawled.length, seeds: extensions.length - crawled.length },
    trendSince,
    extensions,
  };
  fs.mkdirSync(HISTORY, { recursive: true });
  fs.writeFileSync(path.join(DATA, "catalog.json"), JSON.stringify(catalog, null, 1) + "\n");
  const snapshot = Object.fromEntries(extensions.filter((e) => e.downloads !== undefined).map((e) => [e.id, e.downloads!]));
  fs.writeFileSync(path.join(HISTORY, `${today}.json`), JSON.stringify(snapshot) + "\n");
  console.log(`catalog: ${crawled.length} from GitHub + ${catalog.sources.seeds} seeds = ${extensions.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
