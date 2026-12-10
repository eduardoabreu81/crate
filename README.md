# Crate

An unofficial, automatically maintained chart of **Ableton Live extensions**: found by
crawling GitHub every day, ranked by real `.ablx` release downloads.

- `scripts/crawl.ts` — finds repos whose `package.json` depends on Ableton's Extensions SDK,
  reads their manifests and releases, infers categories, merges hand-recorded entries from
  `data/seeds.json` (Gumroad / personal sites) and writes `data/catalog.json` plus a daily
  snapshot in `data/history/` (used for 7-day trends). `data/known.json` remembers every repo
  ever found, because GitHub code search is not deterministic.
- `site/` — the static chart (no framework). `npm run build` writes `dist/`.
- `extension/` — the **Crate** Live extension: right-click any track, clip or scene →
  *Crate: Browse extensions…* opens the chart inside Live. It ships the site and a catalog
  snapshot and fetches the newest catalog when online.
- `.github/workflows/update.yml` — daily crawl, commit, build and GitHub Pages deploy.

```sh
npm install
npm run crawl   # needs GITHUB_TOKEN or a logged-in `gh`
npm run build   # → dist/
cd extension && npm install && npm run package   # → Crate-0.1.0.ablx
```

Crate never re-hosts extension files: downloads come from each author's own release.
Not affiliated with or endorsed by Ableton. Ableton and Live are trademarks of Ableton AG.
The Ableton Extensions SDK packages in `extension/vendor/` are not committed (SDK licence).
