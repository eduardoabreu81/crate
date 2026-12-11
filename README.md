# Crate

**The chart of Ableton Live extensions.** Every extension we can find, on GitHub and beyond,
ranked by real `.ablx` downloads and rebuilt every day. It opens right inside Live, knows what you
have installed, and installs or updates the rest in one click.

**[Open the chart](https://eduardoabreu81.github.io/crate/)** ·
**[Download Crate for Live](https://github.com/eduardoabreu81/crate/releases/latest)**

![Crate inside Ableton Live: open it from the right-click menu, update an extension, restart Live](docs/crate-demo.gif)

## Why

Live extensions are new and scattered: some on GitHub, some on Gumroad, some on personal sites,
most shared as a link in a chat. Crate finds them for you, every day, and puts them in one list you
can search, filter by category and sort by downloads, stars or last update.

## Get it

**On the web.** The chart is at [eduardoabreu81.github.io/crate](https://eduardoabreu81.github.io/crate/).
Nothing to install.

**Inside Live.** Download `Crate-0.1.0.ablx` from the
[latest release](https://github.com/eduardoabreu81/crate/releases/latest) and install it in
Live 12 under *Settings → Extensions* (Developer Mode off). Restart Live, then right-click any
track, clip or scene → *Crate: Browse extensions…*

![The Crate chart in a Live window, in the user's Live theme, with Installed and Install buttons](docs/crate-in-live.png)

Inside Live the chart marks what you already have: **Installed**, **Update** when a newer
version is out, **Restart Live** right after an install. It works offline with the catalog it
ships with, and loads the newest one when you are online.

It also looks like Live: a Browser-style sidebar and list, Live's buttons and toggles, Live's own
Ableton Sans font (read from your Live installation, not shipped with Crate) and the colours of the
theme you chose in Live. Crate Helper is what tells Crate your theme; without it, Crate uses Live's
default dark theme. A theme you change during a session shows up after Live restarts.

**One-click installs (Windows).** Also download `crate-helper.exe` from the release, put it
somewhere it will stay, and double-click it once: it registers itself for `crate://` links.
From then on **Install** and **Update** in the chart do the whole job, and its windows follow
your Live theme too. Run it with `--unregister` to remove it.

## What Crate Helper checks

Before anything is written, the Helper shows you the extension, its version, where it comes from,
where it goes and what its code can do:

![Crate Helper asking to confirm an update and listing what the code can do](docs/helper-confirm.png)

- It only installs extensions that are in the chart, and only from the release their author
  published: a `crate://` link names a chart entry, and the download address always comes from
  the catalog, never from the link.
- It scans the code for network access, file writes, child processes, `eval` and native binaries,
  and tells you which it found. That is a pattern search, not a review: install extensions from
  developers you trust.
- It keeps a backup of the version it replaces.

Crate never re-hosts extension files: every download comes from the author's own release.

## For extension authors

**On GitHub?** You are probably already listed. Crate finds every public repository whose
`package.json` depends on `@ableton-extensions/sdk`. To rank by downloads and get the
one-click **Install** button, attach your `.ablx` to a GitHub release.

**Selling or sharing elsewhere** (Gumroad, your own site)? Open an issue with the link, or a pull
request adding a line to [`data/seeds.json`](data/seeds.json).

![An extension's page in Crate: position, downloads, stars, releases and details](docs/crate-detail.png)

## How it works

- `scripts/crawl.ts` finds repositories that depend on Ableton's Extensions SDK, reads their
  manifests and releases, infers categories, merges the hand-recorded entries from
  `data/seeds.json` and writes `data/catalog.json` plus a daily snapshot in `data/history/`
  (used for 7-day trends). `data/known.json` remembers every repository ever found, because
  GitHub code search is not deterministic.
- `site/` is the static chart, with no framework. `npm run build` writes `dist/`. Inside Live
  (`?live=1`) `site/live.css` restyles it with Live's look; the extension passes the theme colours
  and the location of Live's fonts.
- `extension/` is the Crate extension. It ships the site and a catalog snapshot.
- `helper/` is Crate Helper, the `crate://` handler. It also finds the current Live theme
  (`helper/src/theme.ts`) and writes its colours where the extension can read them.
- `.github/workflows/update.yml` crawls, commits and deploys to GitHub Pages every day.

```sh
npm install
npm run crawl   # needs GITHUB_TOKEN or a logged-in `gh`
npm run build   # → dist/
cd extension && npm install && npm run package   # → Crate-0.1.0.ablx
```

The Ableton Extensions SDK packages in `extension/vendor/` are not committed (SDK licence).

## Limits

- Crate Helper is Windows only for now. On macOS, use the chart and install the `.ablx` yourself.
- `crate-helper.exe` is not code-signed yet, so Windows SmartScreen may warn about an unknown
  publisher.

---

Crate is an unofficial community project, not affiliated with or endorsed by Ableton.
Ableton and Live are trademarks of Ableton AG.
