# Mobile APK Download Tracking — Design Spec

**Date:** 2027-01-02  
**Status:** Approved  
**Approach:** Option A1 — GitHub Releases native `download_count` (zero external accounts, zero servers, zero PII/tracking cookies)

## Goal

Track and display how many times the Terminote Android APK has been downloaded across all GitHub Releases, count downloads initiated from the GitHub Pages `/download.html` page and in-app Android updates without breaking mobile browser reliability, expose live counts on `/download.html` and `README.md`, and provide a zero-dependency terminal script to inspect per-version download totals on demand.

## Non-Goals

- No third-party analytics providers (Cloudflare, Plausible, Umami, Google Analytics).
- No user accounts, cookies, IP logging, device identifiers, or per-user tracking.
- No backend server or database.

## Architecture

### 1. Data & Aggregation (`src/apkRelease.ts`)

Extend the existing GitHub Release response types and add pure, immutable helpers:

- `GitHubReleaseAsset`: add `download_count?: number`.
- `GitHubReleaseResponse`: add `draft?: boolean`.
- New exported types:
  - `ApkVersionDownload`: `{ readonly version: string; readonly tag: string; readonly downloads: number; readonly publishedAt: string; readonly releaseUrl: string }`
  - `ApkDownloadStats`: `{ readonly totalDownloads: number; readonly latestVersion: string; readonly latestDownloads: number; readonly releasesWithApk: number; readonly breakdown: readonly ApkVersionDownload[]; readonly updatedAt: number }`
- New exported constants & helpers:
  - `GITHUB_RELEASES_API = 'https://api.github.com/repos/syntaxboybe/terminote/releases?per_page=100'`
  - `APK_STATS_STORAGE_KEY = 'terminote.apk-stats.v1'`
  - `findLatestApkRelease(releases: readonly GitHubReleaseResponse[])`: returns `{ release, asset }` for the first non-draft release containing an `.apk` asset (preferring `terminote-android.apk`, falling back to the first `.apk` asset), or `null`.
  - `aggregateApkDownloads(releases: readonly GitHubReleaseResponse[], now?: number): ApkDownloadStats`: ignores drafts and releases with no `.apk` assets; sums sanitized non-negative integer `download_count` across every `.apk` asset per release (ignoring `SHA256SUMS.txt` and other non-APK files); computes `totalDownloads`, `latestVersion`, `latestDownloads`, `releasesWithApk`, and `breakdown` ordered newest-first.
  - `formatDownloadCount(count: number): string`: formats non-negative integers via `Intl.NumberFormat('en-US')` (returns `'0'` for invalid/negative values).
  - `isTrackableGitHubAssetUrl(url: string | undefined): url is string`: returns `true` only for HTTPS URLs starting with `https://github.com/syntaxboybe/terminote/releases/` and ending with `.apk`.

### 2. Download Page Live Stats & Beacon (`src/DownloadPage.tsx`, `src/download.css`)

- **Single GitHub API call:** Replace `GET /repos/syntaxboybe/terminote/releases/latest` with `GET /repos/syntaxboybe/terminote/releases?per_page=100`. One request supplies both the latest APK metadata (`version`, `fileName`, `mirrorUrl`, `releaseUrl`, `sizeBytes`, `sha256`, `publishedAt`) and `ApkDownloadStats` across every release (zero extra API rate-limit cost).
- **Resilient caching:** Read/write `ApkDownloadStats` in `localStorage` under `terminote.apk-stats.v1`. If the user is offline or GitHub returns 403 (rate limit), cached stats remain visible; if no cache exists, download stats UI omits the count cleanly (`—` in the metadata row, no badge pill, no console errors).
- **UI (flat terminal design, zero shadows, dynamic theme tokens):**
  - Hero badge strip: when stats are available, display `<count> DOWNLOAD` / `<count> DOWNLOADS` badge pill next to `ANDROID APK · v<version> · 100% OFFLINE`.
  - Package metadata grid (`dl-meta-grid`): add `Downloads` row showing `<total> total · <latest> on v<latestVersion>` (or `<total> total` if only one version matches, or `—` when unavailable).
  - Version breakdown toggle: when `stats.breakdown.length > 1`, render a flat `[by version]` button inside the Downloads metadata cell that expands an inline per-version list (`v0.1.0-beta.9 — 0`, `v0.1.0-beta.8 — 1`, etc.) with `aria-expanded` and accessible labels.
- **Counting GitHub Pages downloads without mobile Brave stalls or double-counting:**
  - `[download apk]` keeps `href={release.apkUrl}` (same-origin `terminote-android.apk` on GitHub Pages) so mobile Brave Custom Tabs never stall on cross-origin 302 redirects.
  - Clicking `[download apk]` invokes `trackPagesApkDownload()`:
    1. If not already pinged during this page session (tracked via `useRef(false)`), and `isTrackableGitHubAssetUrl(release.mirrorUrl)` is true and `release.mirrorUrl !== release.apkUrl`, fire a non-blocking `fetch(release.mirrorUrl, { mode: 'no-cors', keepalive: true, cache: 'no-store' })` wrapped in `try/catch` (errors silently ignored).
    2. Optimistically increment displayed `totalDownloads` and `latestDownloads` by 1 (also guarded by session ref so rapid clicks do not artificially inflate the UI) and persist to `localStorage`.
  - Clicking `[github mirror]` hits GitHub Releases directly, so it does **not** fire the background beacon (zero double-count), and only applies the guarded optimistic `+1` if not already counted in this session.

### 3. Native In-App Android Updates (`src/mobileUpdate.ts`)

- In `parseManifestPayload`, prefer `raw.mirrorUrl` (`https://github.com/syntaxboybe/terminote/releases/.../*.apk`) when trusted, falling back to `raw.apkUrl` (GitHub Pages).
- `MainActivity.java` already validates both `https://github.com/syntaxboybe/terminote/` and `https://syntaxboybe.github.io/terminote/`, follows up to 5 HTTPS redirects natively via `HttpURLConnection` (unaffected by Brave Custom Tab), and verifies the full SHA-256 checksum before launching the installer. Preferring `mirrorUrl` ensures in-app `[update now]` downloads are natively counted by GitHub Releases with zero extra network traffic.

### 4. README Live Badge & Terminal Stats CLI (`README.md`, `scripts/apk-stats.mjs`, `package.json`)

- Add Shields.io live download badge to `README.md` top badge strip:
  `https://img.shields.io/github/downloads/syntaxboybe/terminote/total?label=APK%20downloads&color=9be28f` linking to `https://github.com/syntaxboybe/terminote/releases`.
- Add zero-dependency `scripts/apk-stats.mjs` (wired to `"apk:stats": "node scripts/apk-stats.mjs"` in `package.json`):
  - Queries `https://api.github.com/repos/syntaxboybe/terminote/releases?per_page=100` (attaching `GITHUB_TOKEN` / `GH_TOKEN` if present in env to avoid rate limits).
  - Aggregates `.apk` asset `download_count` per release and prints a clean ASCII summary table + grand total (and supports `--json` flag for scripting).

## Verification & Testing Plan

- Unit tests (`src/apkRelease.test.ts`): `aggregateApkDownloads`, `findLatestApkRelease`, `formatDownloadCount`, `isTrackableGitHubAssetUrl`, draft/non-APK/empty/invalid handling.
- Component & accessibility tests (`src/DownloadPage.test.tsx`): single `/releases?per_page=100` fetch hydration, live badge + metadata + `[by version]` toggle, `localStorage` cache offline fallback, background beacon firing ONLY on `[download apk]` (never on `[github mirror]`), per-session dedupe, and `axe-core` 0 violations.
- Mobile update unit tests (`src/mobileUpdate.test.ts`): verify `mirrorUrl` preferred when trusted and `apkUrl` fallback when `mirrorUrl` absent or untrusted.
- Full verification gate: `oxlint`, `tsc -b`, `vite build`, `vitest run src mcp`, `playwright test`, plus live smoke test of `node scripts/apk-stats.mjs`.
