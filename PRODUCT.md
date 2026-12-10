# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/TypeScript, no framework, hosted on GitHub Pages. A crawler (Node/TypeScript) writes a JSON catalog; a daily GitHub Action re-crawls and republishes. Chosen by the user (2026-12-09).

## Users

- **Primary:** Ableton Live Suite users on the Extensions beta (Live 12.4.5+ / Live 13 beta) looking for extensions to install — producers, sound designers, live performers. Today they dig through a Discord forum channel, GitHub repos, Gumroad pages and personal sites, with no way to compare, see what is maintained, or know what is safe.
- **Secondary:** extension developers who want their work found, and who currently can only post links in the Discord gallery (attaching `.ablx` files there is not allowed).

## Product Purpose

An unofficial, automatically maintained index of Ableton Live extensions: one place to discover, compare and get them, with real signals (downloads, stars, last update, license, price model) instead of hand-curated lists. Success: a Live user finds a useful, maintained extension in under a minute and gets its `.ablx` from the author's own release.

Later phases (not in v1): a safety scan of each `.ablx` bundle, and a desktop installer (install/update/remove in one click, bulk installs).

## Positioning

The only catalog that is built by crawling rather than by hand: one GitHub code search for the SDK dependency found 74 extension repos (2026-12-08), more than the Discord gallery lists, 51 of them shipping `.ablx` release assets with ~26k total downloads. Ableton's own page lists only a handful of tested extensions; the community gallery is explicitly "not tested by us". Crate covers the long tail with live data.

## Operating Context

- Extensions are `.ablx` files (zip: `manifest.json` + bundled JS) installed by dropping them on Live's Settings → Extensions page; Live unzips them into `%LOCALAPPDATA%\Ableton\Extensions\<author>.<name>\` and picks them up after a restart (verified on Windows, Live 12.4.25b3).
- Sources: GitHub (automatic, via the code-search signature `"@ableton-extensions/sdk"` in `package.json`, plus releases API for `.ablx` assets and download counts); Gumroad and personal sites (seeded from known links, enriched from public pages); the Discord `#extensions-community-gallery` forum (not scraped — Discord forbids automating user accounts; a bot would need the moderators' consent).
- Ableton appears to be preparing an official add-on distribution channel (`application/vnd.ableton.extensions` backend in Live's AddOns host), likely curated.

## Capabilities and Constraints

- v1: browse, search, filter (category, free/pay-what-you-want/paid, open source), sort (popular, trending, recently updated, stars), extension detail with links to the source and the author's download.
- Never re-host other people's `.ablx` files; link to the author's release or store page.
- Trending needs daily snapshots; until history exists, trending is unavailable rather than faked.
- Name and branding must not use "Ableton" or Ableton marks (SDK license, Ableton branding guidelines). Use "for Ableton Live" descriptively only.
- Language: English.
- Undecided: final name (see Brand Commitments), domain, whether to ask Discord moderators for a bot.

## Brand Commitments

- Working name **Crate** (from crate digging). The user notes it evokes Serato DJ's "crates"; accepted for now, may change.
- Unofficial, community-made: must say so plainly.

## Evidence on Hand

- Live crawl data: 74 repos, stars, release `.ablx` assets and download counts from the GitHub API (crawler output in `data/`).
- Known non-GitHub extensions from the Discord gallery (Gumroad / personal sites), recorded by hand in `data/seeds.json` with their public links only.
- No testimonials, user counts, or install statistics of our own exist. Do not fabricate any.

## Product Principles

1. Data over opinion: every ranking signal is real and sourced; show where a number comes from.
2. The author owns the download: Crate links out, never re-hosts.
3. Honest about state: unmaintained, unlicensed or unverified items are labelled, not hidden.
4. Fast to scan: a Live user should compare dozens of extensions at a glance.
5. Unofficial and neutral: no Ableton branding, no paid placement.

## Accessibility & Inclusion

WCAG 2.1 AA as the baseline (contrast, keyboard navigation, reduced motion).
