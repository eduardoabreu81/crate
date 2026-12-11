// Crate — chart UI. Runs on the web and inside Live (the Crate extension opens this
// page in a modal webview and passes ?live=1).
import { CATEGORIES, type Catalog, type Category, type Extension } from "../scripts/catalog.js";

type SortKey = "downloads" | "stars" | "updated" | "trending";

interface State {
  q: string;
  cat: Category | "All";
  sort: SortKey;
  price: Set<string>;
  source: Set<string>;
  ablx: boolean;
  open: boolean;
  archived: boolean;
  since: number;
  selected: string | null;
}

const params = new URLSearchParams(location.search);
const IN_LIVE = params.get("live") === "1";
/** The live catalog, published by the daily crawl. The copy beside the page is the fallback. */
const REMOTE = params.get("data") || "https://raw.githubusercontent.com/eduardoabreu81/crate/main/data/catalog.json";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const fmt = new Intl.NumberFormat("en-GB");
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

let catalog: Catalog | null = null;

// ------------------------------------------------------------------ installed (Live only)

/** One installed extension, as the Crate extension read it from Live's Extensions folder. */
interface Local { f: string; n: string; a: string; v: string; /** installed during this Live session: loads after a restart */ r?: boolean }
const LOCALS: Local[] = (() => {
  if (!IN_LIVE) return [];
  try {
    const list = JSON.parse(params.get("inst") ?? "[]");
    return Array.isArray(list) ? list.filter((x) => x && typeof x.f === "string").map((x) => ({ f: x.f, n: String(x.n ?? x.f), a: String(x.a ?? ""), v: String(x.v ?? ""), r: x.r === 1 })) : [];
  } catch { return []; }
})();
/** Catalog id → what is installed for it; filled once the catalog loads. */
let installedMap = new Map<string, Local>();

/** Same rule Live uses for folder names: "Oli Larkin" → "oli-larkin". */
const slug = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";

function matchInstalled(exts: Extension[]): Map<string, Local> {
  const byFolder = new Map(LOCALS.map((l) => [l.f, l]));
  const byName = new Map<string, Local[]>();
  for (const l of LOCALS) byName.set(slug(l.n), [...(byName.get(slug(l.n)) ?? []), l]);
  const map = new Map<string, Local>();
  for (const e of exts) {
    // Folder first (author + name, exactly as Live names it); a unique name match as fallback.
    const hit = byFolder.get(`${slug(e.author)}.${slug(e.name)}`) ?? (byName.get(slug(e.name))?.length === 1 ? byName.get(slug(e.name))![0] : undefined);
    if (hit) map.set(e.id, hit);
  }
  return map;
}

/** Loose semver compare: "v1.2.0" vs "1.1.0". Pre-releases sort before their release. */
function newer(a?: string, b?: string): boolean {
  const parse = (v: string) => {
    const m = v.trim().replace(/^v/i, "").match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-(.+))?/);
    return m ? { n: [+m[1]!, +(m[2] ?? 0), +(m[3] ?? 0)], pre: m[4] ?? null } : null;
  };
  const x = a ? parse(a) : null, y = b ? parse(b) : null;
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i]! > y.n[i]!;
  if (x.pre === y.pre) return false;
  if (x.pre === null) return true;
  if (y.pre === null) return false;
  return x.pre.localeCompare(y.pre, "en", { numeric: true }) > 0;
}
const updateFor = (e: Extension) => {
  const l = installedMap.get(e.id);
  return !!l && newer(e.latestVersion, l.v);
};
let rank = new Map<string, number>();
let mostStarred: string | null = null;

const state: State = {
  q: params.get("q") ?? "",
  cat: (CATEGORIES as readonly string[]).includes(params.get("cat") ?? "") ? (params.get("cat") as Category) : "All",
  sort: (["downloads", "stars", "updated", "trending"].includes(params.get("sort") ?? "") ? params.get("sort") : "downloads") as SortKey,
  price: new Set(params.getAll("price")),
  source: new Set(params.getAll("source")),
  ablx: params.get("ablx") === "1",
  open: params.get("open") === "1",
  archived: params.get("archived") === "1",
  since: Number(params.get("since") ?? 0) || 0,
  selected: params.get("ext"),
};

// ------------------------------------------------------------------ data

async function load(): Promise<Catalog> {
  const tryFetch = async (url: string) => {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${res.status}`);
    return (await res.json()) as Catalog;
  };
  // Inside Live the bundled copy may be weeks old: prefer the published one when reachable.
  if (IN_LIVE) {
    const remote = await Promise.race([tryFetch(REMOTE).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3500))]);
    if (remote) return remote;
    const embedded = (window as unknown as { CRATE_CATALOG?: Catalog }).CRATE_CATALOG;
    if (embedded) return embedded;
  }
  const local = await tryFetch("data/catalog.json").catch(() => null);
  return local ?? tryFetch(REMOTE);
}

const now = () => (catalog ? Date.parse(catalog.generatedAt) : Date.now());
const daysAgo = (iso?: string) => (iso ? (now() - Date.parse(iso)) / 86_400_000 : Infinity);

function matches(e: Extension, ignoreCat = false): boolean {
  if (!state.archived && e.archived) return false;
  if (!ignoreCat && state.cat !== "All" && !e.categories.includes(state.cat)) return false;
  if (state.price.size && !state.price.has(e.price)) return false;
  if (state.source.size && !state.source.has(e.source)) return false;
  if (state.ablx && !(e.assets && e.assets.length)) return false;
  if (state.open && !e.openSource) return false;
  if (state.since && daysAgo(e.updatedAt) > state.since) return false;
  if (state.q) {
    const hay = `${e.name} ${e.author} ${e.description} ${(e.collection ?? []).join(" ")} ${(e.topics ?? []).join(" ")}`.toLowerCase();
    if (!state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function sorted(list: Extension[]): Extension[] {
  const by: Record<SortKey, (a: Extension, b: Extension) => number> = {
    downloads: (a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || a.name.localeCompare(b.name),
    stars: (a, b) => (b.stars ?? -1) - (a.stars ?? -1),
    updated: (a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
    trending: (a, b) => (b.trend7d ?? -1) - (a.trend7d ?? -1),
  };
  return [...list].sort(by[state.sort]);
}

// ------------------------------------------------------------------ rendering

const ICON_DL = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m0 0 3.5-3.5M8 10 4.5 6.5M3 13h10"/></svg>`;
const ICON_OUT = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3 7 9"/></svg>`;
const ICON_RESTART = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3 3 7-7"/></svg>`;
const ICON_BACK = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>`;

const HELPER_URL = "https://github.com/eduardoabreu81/crate/releases/latest";
const installable = (e: Extension) => e.source === "github" && !!e.getUrl && !!e.assets?.length;
const installLink = (e: Extension) => `crate://install?id=${encodeURIComponent(e.id)}`;

function getAction(e: Extension, compact = false): string {
  const local = installedMap.get(e.id);
  if (local?.r) return `<span class="btn pending" title="${esc(e.name)}${local.v ? ` ${esc(local.v)}` : ""} is installed. Live loads it after a restart.">${ICON_RESTART}Restart Live</span>`;
  if (local) {
    if (updateFor(e) && installable(e)) {
      const up = `<a class="btn update" href="${installLink(e)}" data-install data-id="${esc(e.id)}" title="Installed: ${esc(local.v)} · latest: ${esc(e.latestVersion!.replace(/^v/i, ""))}">${ICON_DL}Update</a>`;
      return compact ? up : `${up}<a class="btn ghost" href="${esc(e.getUrl!)}" download data-get>Get .ablx</a>`;
    }
    const done = `<span class="btn done" title="Installed in Live${local.v ? `: version ${esc(local.v)}` : ""}">${ICON_CHECK}Installed</span>`;
    if (compact || !installable(e)) return done;
    return `${done}<a class="btn ghost" href="${installLink(e)}" data-install data-id="${esc(e.id)}">Reinstall</a>`;
  }
  if (installable(e)) {
    const install = `<a class="btn" href="${installLink(e)}" data-install data-id="${esc(e.id)}">${ICON_DL}Install</a>`;
    if (compact) return install;
    return `${install}<a class="btn ghost" href="${esc(e.getUrl!)}" download data-get>Get .ablx</a>`;
  }
  const label = e.source === "gumroad" ? "Store" : e.source === "web" ? "Website" : "Source";
  return `<a class="btn ghost" href="${esc(e.getUrl || e.url)}" target="_blank" rel="noopener" data-out>${label}${ICON_OUT}</a>`;
}

function flags(e: Extension): string {
  const out: string[] = [];
  if (e.id === mostStarred) out.push(`<span class="flag">Most starred</span>`);
  if (daysAgo(e.updatedAt) <= 7) out.push(`<span class="flag">Updated this week</span>`);
  if (e.collection) out.push(`<span class="flag quiet">Collection · ${e.collection.length}</span>`);
  if (e.price === "pwyw") out.push(`<span class="flag quiet">Pay what you want</span>`);
  if (e.price === "paid") out.push(`<span class="flag quiet">Paid</span>`);
  if (e.source !== "github" && e.price === "unknown") out.push(`<span class="flag quiet">Price on store</span>`);
  if (e.archived) out.push(`<span class="flag quiet">Archived</span>`);
  return out.length ? `<span class="flags">${out.join("")}</span>` : "";
}

/** Has a value for the current sort, so it earns a position in that ordering. */
function hasSortValue(e: Extension): boolean {
  if (state.sort === "stars") return e.stars !== undefined;
  if (state.sort === "updated") return !!e.updatedAt;
  if (state.sort === "trending") return e.trend7d !== undefined && e.trend7d !== null;
  return rank.has(e.id);
}

function row(e: Extension, i: number, list: Extension[]): string {
  // The number follows the chosen order: download chart position, or place by stars / update / trend.
  const r = state.sort === "downloads" ? rank.get(e.id) : hasSortValue(e) ? i + 1 : undefined;
  const posCls = r ? (r <= 10 ? "pos" : "pos dim") : "pos none";
  const next = list[i + 1];
  const closesTop = state.sort === "downloads" && r !== undefined && r <= 10 && (!next || (rank.get(next.id) ?? 99) > 10);
  const desc = e.description
    ? `<span class="desc">${esc(e.description)}</span>`
    : `<span class="desc missing">No description on ${e.source === "github" ? "GitHub" : "the store page"}.</span>`;
  const dl = e.downloads !== undefined ? fmt.format(e.downloads) : "—";
  const st = e.stars !== undefined ? fmt.format(e.stars) : "—";
  const up = e.updatedAt ? dateFmt.format(new Date(e.updatedAt)) : "—";
  return `<div class="row${closesTop ? " top-close" : ""}" role="row" data-id="${esc(e.id)}" aria-selected="${state.selected === e.id}">
    <span class="${posCls}" role="cell" aria-label="${r ? `Number ${r}` : "Not ranked"}">${r ?? "—"}</span>
    <span class="name" role="cell"><span class="title"><a href="?ext=${encodeURIComponent(e.id)}" data-open>${esc(e.name)}</a><span class="author">${esc(e.author)}</span></span>${desc}${flags(e)}</span>
    <span class="num" role="cell">${dl}</span>
    <span class="num small" role="cell">${st}</span>
    <span class="date" role="cell">${up}</span>
    <span class="act" role="cell">${getAction(e, true)}</span>
    <span class="meta-m">${e.downloads !== undefined ? `<span>${dl} downloads</span>` : ""}${e.stars !== undefined ? `<span>${st} stars</span>` : ""}<span>${up}</span></span>
    ${closesTop ? `<span class="top-flag" aria-hidden="true">Top ${r}</span>` : ""}
  </div>`;
}

function renderCats() {
  if (!catalog) return;
  const base = catalog.extensions.filter((e) => matches(e, true));
  const counts = new Map<string, number>([["All", base.length]]);
  for (const c of CATEGORIES) counts.set(c, base.filter((e) => e.categories.includes(c)).length);
  $("#cats").innerHTML = (["All", ...CATEGORIES] as const)
    .map((c) => {
      const n = counts.get(c) ?? 0;
      if (n === 0 && state.cat !== c && c !== "All") return "";
      return `<button class="cat" data-cat="${c}" aria-current="${state.cat === c}"><span>${c}</span><b>${n}</b></button>`;
    })
    .join("");
}

/** Re-renders the chart; rows that stay animate from their old position (FLIP), like a chart reshuffling. */
function renderRows(animate = false) {
  if (!catalog) return;
  const rowsEl = $("#rows");
  const before = new Map<string, number>();
  if (animate) rowsEl.querySelectorAll<HTMLElement>(".row").forEach((el) => before.set(el.dataset.id!, el.getBoundingClientRect().top));

  const list = sorted(catalog.extensions.filter((e) => matches(e)));
  const ranked = state.sort === "downloads" ? list.filter((e) => rank.has(e.id)) : list;
  const unranked = state.sort === "downloads" ? list.filter((e) => !rank.has(e.id)) : [];
  let html = ranked.map((e, i) => row(e, i, ranked)).join("");
  if (unranked.length) {
    html += `<div class="section-break" role="row"><h2 role="cell">Off the chart</h2><p>No public download counts: sold or hosted outside GitHub releases. Listed by name.</p></div>`;
    const byName = unranked.sort((a, b) => a.name.localeCompare(b.name));
    html += byName.map((e, i) => row(e, i, byName)).join("");
  }
  rowsEl.innerHTML = html;
  $("#empty").hidden = list.length > 0;
  $("#table").hidden = list.length === 0;
  $("#count").innerHTML = `<b>${list.length}</b> of ${catalog.extensions.length} extensions${state.q ? ` matching “${esc(state.q)}”` : ""}`;

  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    rowsEl.querySelectorAll<HTMLElement>(".row").forEach((el, i) => {
      const old = before.get(el.dataset.id!);
      const top = el.getBoundingClientRect().top;
      if (old !== undefined && Math.abs(old - top) < 1) return;
      if (top > innerHeight + 200) return; // off screen: nothing to show
      const frames: Keyframe[] = old === undefined
        ? [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }]
        : [{ transform: `translateY(${Math.max(-innerHeight, Math.min(innerHeight, old - top))}px)` }, { transform: "none" }];
      el.animate(frames, { duration: 560, easing: "cubic-bezier(0.16, 1, 0.3, 1)", delay: Math.min(i, 16) * 12, fill: "backwards" });
    });
  }
}

function renderSide() {
  if (!catalog) return;
  const side = $("#side");
  const sel = state.selected ? catalog.extensions.find((e) => e.id === state.selected) : null;
  if (sel) {
    side.innerHTML = detail(sel);
    return;
  }
  const exts = catalog.extensions;
  const starred = exts.filter((e) => e.stars !== undefined).sort((a, b) => b.stars! - a.stars!).slice(0, 6);
  const fresh = exts.filter((e) => e.updatedAt).sort((a, b) => b.updatedAt!.localeCompare(a.updatedAt!)).slice(0, 5);
  const lead = starred[0];
  const newEntry = catalog.trendSince ? highestNew(exts) : null;
  const trendNote = `<p class="note"><b>Weekly movement starts after 7 days of snapshots.</b>Crate saves one snapshot of download counts per day. Climbers and new entries appear once a week of history exists.</p>`;
  side.innerHTML = `
    <section class="panel"><h2>Highest new entry</h2>${newEntry ? miniList([newEntry], (e) => `+${fmt.format(e.trend7d ?? 0)}`) : trendNote}</section>
    <section class="panel"><h2>Most starred</h2>
      ${lead ? `<div class="lead-star"><span class="big">${fmt.format(lead.stars!)}<small>stars</small></span><button class="lead-name" data-pick="${esc(lead.id)}">${esc(lead.name)}</button><span class="author">${esc(lead.author)}${rank.get(lead.id) ? ` · No. ${rank.get(lead.id)} by downloads` : ""}</span></div>` : ""}
      ${miniList(starred.slice(1), (e) => fmt.format(e.stars!), 2)}
    </section>
    <section class="panel"><h2>Just updated</h2>${miniList(fresh, (e) => dateFmt.format(new Date(e.updatedAt!)).replace(/ \d{4}$/, ""))}</section>`;
}

function highestNew(exts: Extension[]): Extension | null {
  return exts.filter((e) => (e.trend7d ?? 0) > 0).sort((a, b) => (b.trend7d ?? 0) - (a.trend7d ?? 0))[0] ?? null;
}

function miniList(list: Extension[], value: (e: Extension) => string, start = 1): string {
  return `<ol class="mini">${list
    .map((e, i) => `<li><span class="n">${start + i}</span><button data-pick="${esc(e.id)}">${esc(e.name)}</button><span class="v">${value(e)}</span></li>`)
    .join("")}</ol>`;
}

function detail(e: Extension): string {
  const r = rank.get(e.id);
  const kb = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
  const versions = (e.assets ?? [])
    .map((a) => `<li><span class="tag">${esc(a.tag)}<span class="author">${esc(a.name)} · ${kb(a.size)}</span></span><span class="dl">${fmt.format(a.downloads)}</span><a class="icon-link" href="${esc(a.url)}" download data-get aria-label="Download ${esc(a.name)}">${ICON_DL}</a></li>`)
    .join("");
  const facts: [string, string][] = [];
  facts.push(["Get it from", e.source === "github" ? "GitHub release" : e.source === "gumroad" ? "Gumroad" : "Author’s website"]);
  facts.push(["Price", { free: "Free", pwyw: "Pay what you want", paid: "Paid", unknown: "See the store page" }[e.price]]);
  if (e.license !== undefined) facts.push(["Licence", e.license && e.license !== "NOASSERTION" ? esc(e.license) : "Not stated"]);
  facts.push(["Categories", e.categories.join(", ")]);
  const local = installedMap.get(e.id);
  if (local) facts.push(["Installed", `${esc(local.v || "Yes")}${local.r ? " · restart Live to load it" : updateFor(e) ? " · update available" : ""}`]);
  if (e.latestVersion) facts.push(["Latest", esc(e.latestVersion)]);
  if (e.createdAt) facts.push(["First published", dateFmt.format(new Date(e.createdAt))]);
  if (e.collection) facts.push(["Contains", esc(e.collection.join(", "))]);

  return `<article class="detail" aria-labelledby="dTitle">
    <button class="back" data-back>${ICON_BACK}Back to the chart overview</button>
    ${r ? `<span class="detail-pos" aria-label="Number ${r}">No.${r}</span>` : `<span class="detail-pos none">Off the chart</span>`}
    <div><h2 id="dTitle">${esc(e.name)}</h2><p class="by">by ${esc(e.author)}${e.repo ? ` · <a href="${esc(e.url)}" target="_blank" rel="noopener" data-out>${esc(e.repo)}</a>` : ""}</p></div>
    <p class="lede">${e.description ? esc(e.description) : "The author has not written a description yet."}</p>
    <dl class="stats">
      <div><dt>Downloads</dt><dd>${e.downloads !== undefined ? fmt.format(e.downloads) : "—"}</dd></div>
      <div><dt>Stars</dt><dd>${e.stars !== undefined ? fmt.format(e.stars) : "—"}</dd></div>
      <div><dt>Updated</dt><dd>${e.updatedAt ? dateFmt.format(new Date(e.updatedAt)).replace(/ \d{4}$/, "") : "—"}</dd></div>
    </dl>
    <div class="actions">${getAction(e)}${e.repo ? `<a class="btn ghost" href="${esc(e.url)}" target="_blank" rel="noopener" data-out>Source${ICON_OUT}</a>` : ""}</div>
    ${versions ? `<div><h3>Releases</h3><ul class="versions">${versions}</ul></div>` : ""}
    <div><h3>Details</h3><dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></div>
    <div><h3>Install</h3><ol class="steps">
      <li>${e.assets?.length ? "Download the .ablx file." : "Get the .ablx from the author’s page."}</li>
      <li>In Live, open Settings → Extensions and drop the file there.</li>
      <li>Restart Live when it asks.</li>
    </ol></div>
  </article>`;
}

function renderFreshness() {
  if (!catalog) return;
  const d = new Date(catalog.generatedAt);
  $("#freshness").innerHTML = `<b>${catalog.extensions.length} extensions</b> · updated ${timeFmt.format(d)} UTC<br>Unofficial · rebuilt daily from GitHub`;
  const trend = $<HTMLButtonElement>("#sortTrending");
  trend.setAttribute("aria-disabled", String(!catalog.trendSince));
  trend.title = catalog.trendSince ? `Download growth since ${catalog.trendSince}` : "Needs 7 days of daily snapshots";
}

function syncUrl() {
  const p = new URLSearchParams();
  if (IN_LIVE) p.set("live", "1");
  if (state.q) p.set("q", state.q);
  if (state.cat !== "All") p.set("cat", state.cat);
  if (state.sort !== "downloads") p.set("sort", state.sort);
  state.price.forEach((v) => p.append("price", v));
  state.source.forEach((v) => p.append("source", v));
  if (state.ablx) p.set("ablx", "1");
  if (state.open) p.set("open", "1");
  if (state.archived) p.set("archived", "1");
  if (state.since) p.set("since", String(state.since));
  if (state.selected) p.set("ext", state.selected);
  const s = p.toString(); // notice/name are one-shot and dropped here
  try { history.replaceState(null, "", s ? `?${s}` : location.pathname); } catch { /* file: pages in some webviews */ }
  const active = state.price.size + state.source.size + +state.ablx + +state.open + +state.archived + +!!state.since;
  $("#activeFilters").textContent = active ? `(${active})` : "";
}

function render(animate = false) {
  renderCats();
  renderRows(animate);
  renderSide();
  syncUrl();
}

function select(id: string | null) {
  state.selected = id;
  document.querySelectorAll<HTMLElement>(".row").forEach((r) => r.setAttribute("aria-selected", String(r.dataset.id === id)));
  renderSide();
  syncUrl();
  const side = $("#side");
  if (id && matchMedia("(max-width: 1120px)").matches) side.scrollIntoView({ behavior: "smooth", block: "start" });
  else side.scrollTop = 0;
  if (id) side.querySelector<HTMLElement>("[data-back]")?.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ events

function bind() {
  const q = $<HTMLInputElement>("#q");
  q.value = state.q;
  let t = 0;
  q.addEventListener("input", () => {
    clearTimeout(t);
    t = window.setTimeout(() => { state.q = q.value.trim(); render(); }, 120);
  });
  document.addEventListener("keydown", (ev) => {
    const typing = (ev.target as HTMLElement).closest("input, textarea, select");
    if (ev.key === "/" && !typing) { ev.preventDefault(); q.focus(); q.select(); }
    if (ev.key === "Escape") {
      if (document.activeElement === q && q.value) { q.value = ""; state.q = ""; render(); }
      else if (state.selected) select(null);
      else if (IN_LIVE) closeDialog();
    }
  });

  $("#cats").addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>(".cat");
    if (!b || b.disabled) return;
    state.cat = b.dataset.cat as State["cat"];
    render(true);
  });
  $("#sort").addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    state.sort = b.dataset.sort as SortKey;
    document.querySelectorAll("#sort button").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    render(true);
  });
  document.querySelectorAll<HTMLButtonElement>("#sort button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.sort === state.sort)));

  const form = $<HTMLFormElement>("#filters");
  for (const el of form.querySelectorAll<HTMLInputElement>("input")) {
    if (el.name === "price") el.checked = state.price.has(el.value);
    if (el.name === "source") el.checked = state.source.has(el.value);
    if (el.name === "ablx") el.checked = state.ablx;
    if (el.name === "open") el.checked = state.open;
    if (el.name === "archived") el.checked = state.archived;
    if (el.name === "since") el.checked = el.value === String(state.since || "");
  }
  form.addEventListener("change", () => {
    const fd = new FormData(form);
    state.price = new Set(fd.getAll("price") as string[]);
    state.source = new Set(fd.getAll("source") as string[]);
    state.ablx = fd.has("ablx");
    state.open = fd.has("open");
    state.archived = fd.has("archived");
    state.since = Number(fd.get("since") || 0);
    render(true);
  });
  const resetAll = () => {
    Object.assign(state, { q: "", cat: "All", price: new Set(), source: new Set(), ablx: false, open: false, archived: false, since: 0 });
    for (const el of form.querySelectorAll<HTMLInputElement>("input")) el.checked = el.name === "since" && el.value === "";
    q.value = "";
    render(true);
  };
  form.addEventListener("reset", (ev) => { ev.preventDefault(); resetAll(); });
  $("#emptyReset").addEventListener("click", resetAll);
  $("#railToggle").addEventListener("click", () => {
    const rail = $(".rail");
    const open = rail.classList.toggle("open");
    $("#railToggle").setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement;
    const pick = target.closest<HTMLElement>("[data-pick]");
    if (pick) { select(pick.dataset.pick!); return; }
    if (target.closest("[data-back]")) { select(null); return; }
    // Live's dialog cannot download or open tabs: hand links to the extension, which
    // opens them in the default browser and reopens Crate where the visitor was.
    const inst = target.closest<HTMLAnchorElement>("a[data-install]");
    if (inst) {
      ev.preventDefault();
      requestInstall(inst);
      return;
    }
    const link = target.closest<HTMLAnchorElement>("a[data-get], a[data-out]");
    if (link && IN_LIVE) {
      ev.preventDefault();
      const name = link.closest(".row, .detail")?.querySelector("a[data-open], h2")?.textContent?.trim() ?? "";
      closeDialog({ action: "open", url: link.href, kind: link.hasAttribute("data-get") ? "get" : "out", name, query: location.search });
      return;
    }
    const open = target.closest<HTMLAnchorElement>("a[data-open]");
    const r = target.closest<HTMLElement>(".row");
    if (open || (r && !target.closest("a, button"))) {
      ev.preventDefault();
      if (r?.dataset.id) select(r.dataset.id);
    }
  });
}

// ------------------------------------------------------------------ inside Live

interface LiveHost { postMessage(m: unknown): void }
function host(): LiveHost | null {
  const w = window as unknown as { webkit?: { messageHandlers?: { live?: LiveHost } }; chrome?: { webview?: LiveHost } };
  return w.webkit?.messageHandlers?.live ?? w.chrome?.webview ?? null;
}
function closeDialog(result: Record<string, unknown> = { action: "close" }) {
  host()?.postMessage({ method: "close_and_send", params: [JSON.stringify(result)] });
}
function toast(html: string, copy?: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.innerHTML = html + (copy ? `<button type="button" class="btn ghost">Copy link</button>` : "");
  document.body.appendChild(el);
  el.querySelector("button")?.addEventListener("click", async (ev) => {
    const b = ev.currentTarget as HTMLButtonElement;
    try { await navigator.clipboard.writeText(copy!); b.textContent = "Link copied"; } catch { b.textContent = copy!; }
  });
  setTimeout(() => el.remove(), 10000);
}
// ------------------------------------------------------------------ installing

const HELPER_KEY = "crate.helper";
const hasHelper = () => { try { return localStorage.getItem(HELPER_KEY) === "1"; } catch { return false; } };
const rememberHelper = () => { try { localStorage.setItem(HELPER_KEY, "1"); } catch { /* storage off */ } };

function nameFor(a: HTMLElement): string {
  return a.closest(".row, .detail")?.querySelector("a[data-open], h2")?.textContent?.trim() ?? "";
}

function launchInstall(a: HTMLAnchorElement) {
  rememberHelper();
  if (IN_LIVE) {
    closeDialog({ action: "open", url: a.href, kind: "install", name: nameFor(a), query: location.search });
  } else {
    location.href = a.href; // crate:// → Crate Helper
    toast(`<b>Crate Helper is opening</b><span>Confirm in its window, then restart Live to load ${esc(nameFor(a) || "the extension")}.</span>`);
  }
}

/** First time: explain that Install needs Crate Helper, and offer the plain download. */
function requestInstall(a: HTMLAnchorElement) {
  if (hasHelper()) return launchInstall(a);
  const ext = catalog?.extensions.find((e) => e.id === a.dataset.id);
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast toast-choice";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Install with Crate Helper");
  el.innerHTML = `<b>One-click install uses Crate Helper</b>
    <span>A small Windows app that installs extensions from their author’s GitHub release, after showing you what the code can do. Set it up once.</span>
    <div class="choice">
      <button type="button" class="btn primary" data-c="go">I have it, install</button>
      <a class="btn ghost" href="${HELPER_URL}" target="_blank" rel="noopener" data-out>Get Crate Helper</a>
      ${ext?.getUrl ? `<a class="btn ghost" href="${esc(ext.getUrl)}" download data-get>Just download .ablx</a>` : ""}
      <button type="button" class="linkish" data-c="x">Not now</button>
    </div>`;
  document.body.appendChild(el);
  el.querySelector<HTMLButtonElement>('[data-c="go"]')!.focus();
  el.addEventListener("click", (ev) => {
    const c = (ev.target as HTMLElement).closest<HTMLElement>("[data-c]")?.dataset.c;
    if (c === "go") { el.remove(); launchInstall(a); }
    if (c === "x") el.remove();
  });
}

/** Shown after the extension reopened Crate having handed a link to the browser. */
function liveNotice() {
  const kind = params.get("notice");
  if (!kind) return;
  const name = params.get("name") || "the extension";
  if (kind === "install") toast(`<b>Crate Helper is installing ${esc(name)}</b><span>Confirm in its window, then restart Live to load it.</span>`);
  else if (kind === "get") toast(`<b>Downloading ${esc(name)} in your browser</b><span>When it finishes, open Live’s Settings → Extensions and drop the .ablx there.</span>`);
  else toast(`<b>Opened in your browser</b><span>${esc(name)} is in a new browser tab.</span>`);
}

/** Ableton Sans, loaded from the user's own Live install (the extension sends candidate folders). */
function liveFonts() {
  const bases = (params.get("fonts") ?? "").split("|").filter((b) => /^file:\/\/\/[^"'()\\\s]+\/$/.test(b)).slice(0, 6);
  if (!bases.length) return;
  const src = (file: string) => bases.map((b) => `url("${b}${file}") format("truetype")`).join(", ");
  const faces: [string, string, number, string][] = [
    ["Live Sans", "AbletonSansSmall-Regular.ttf", 400, "normal"],
    ["Live Sans", "AbletonSansSmall-Bold.ttf", 700, "normal"],
    ["Live Sans", "AbletonSansSmall-RegularItalic.ttf", 400, "italic"],
    ["Live Sans Display", "AbletonSans-Light.ttf", 300, "normal"],
  ];
  const style = document.createElement("style");
  style.textContent = faces.map(([family, file, weight, st]) => `@font-face{font-family:"${family}";src:${src(file)};font-weight:${weight};font-style:${st};font-display:block}`).join("\n");
  document.head.appendChild(style);
}

/** Live's look: the class and theme colours are set in index.html before paint; this adds the fonts
 *  and moves the categories into the sidebar, where Live's Browser keeps them. */
function liveChrome() {
  document.documentElement.classList.add("in-live");
  liveFonts();
  const rail = $(".rail");
  const head = (text: string) => Object.assign(document.createElement("p"), { className: "live-head", textContent: text });
  rail.prepend(head("Categories"), $("#cats"));
  $<HTMLInputElement>("#q").placeholder = "Search extensions (/)";
  $(".brand-sub").textContent = "Extensions for Ableton Live";
  const close = document.createElement("button");
  close.className = "btn ghost live-close";
  close.type = "button";
  close.textContent = "Close";
  close.addEventListener("click", () => closeDialog());
  $(".topbar").appendChild(close);
}

// ------------------------------------------------------------------ boot

function skeleton() {
  $("#rows").innerHTML = Array.from({ length: 10 }, () =>
    `<div class="row skeleton" aria-hidden="true"><span class="s-pos"></span><span style="width:70%"></span><span></span><span></span><span></span><span></span></div>`).join("");
}

async function boot() {
  if (IN_LIVE) { liveChrome(); liveNotice(); }
  bind();
  skeleton();
  try {
    catalog = await load();
  } catch {
    $("#rows").innerHTML = `<p class="error">The chart could not be loaded. Check your connection and reload.</p>`;
    $("#freshness").textContent = "Offline";
    return;
  }
  const ranked = catalog.extensions.filter((e) => (e.downloads ?? 0) > 0).sort((a, b) => b.downloads! - a.downloads! || (b.stars ?? 0) - (a.stars ?? 0));
  rank = new Map(ranked.map((e, i) => [e.id, i + 1]));
  mostStarred = catalog.extensions.reduce<Extension | null>((m, e) => ((e.stars ?? -1) > (m?.stars ?? -1) ? e : m), null)?.id ?? null;
  installedMap = matchInstalled(catalog.extensions);
  if (state.sort === "trending" && !catalog.trendSince) state.sort = "downloads";
  renderFreshness();
  render();
}

void boot();
