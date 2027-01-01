# Mobile APK Download Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track and display all-time and per-version Android APK download counts using GitHub Releases native `download_count`, with Pages click counting, in-app update counting, live `/download.html` stats, README badge, and a CLI stats script.

**Architecture:** Extend `src/apkRelease.ts` with immutable GitHub Releases aggregation helpers, update `src/DownloadPage.tsx` to hydrate both release metadata and download stats from a single `/releases?per_page=100` call with `localStorage` caching and a deduplicated `no-cors` GitHub asset beacon on Pages download clicks, prefer `mirrorUrl` in `src/mobileUpdate.ts` so native Android in-app updates are counted directly, and add a Shields.io badge in `README.md` plus a zero-dependency `scripts/apk-stats.mjs` CLI.

**Tech Stack:** TypeScript, React 19, Vite 8, Vitest + Testing Library + axe-core, Playwright, Node.js 22 ESM.

## Global Constraints

- Never use `npm`; run local binaries directly (`./node_modules/.bin/oxlint`, `./node_modules/.bin/tsc`, `./node_modules/.bin/vite`, `./node_modules/.bin/vitest`, `XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test`).
- Zero new runtime dependencies; zero third-party analytics or cookies.
- Flat terminal UI aesthetic: zero box-shadows, dynamic CSS theme tokens (`--black`, `--panel`, `--line`, `--green`, `--muted`, `--text`).
- Immutable state updates only; strict TDD (RED -> GREEN -> REFACTOR).
- If APK is rebuilt/updated, upload APK assets to GitHub Release BEFORE pushing `main`.

---

### Task 1: APK Download Aggregation & Release Helpers (`src/apkRelease.ts`)

**Files:**
- Modify: `src/apkRelease.ts`
- Create: `src/apkRelease.test.ts`

**Interfaces:**
- Consumes: `GITHUB_APK_LATEST_URL`, `GITHUB_RELEASES_URL` from `./nativeBridge`; `APP_VERSION` from `./version`.
- Produces:
  - `GITHUB_RELEASES_API: string`
  - `APK_STATS_STORAGE_KEY: string`
  - `ApkVersionDownload` & `ApkDownloadStats` types
  - `findLatestApkRelease(releases: readonly GitHubReleaseResponse[]): { release: GitHubReleaseResponse; asset: GitHubReleaseAsset } | null`
  - `aggregateApkDownloads(releases: readonly GitHubReleaseResponse[], now?: number): ApkDownloadStats`
  - `formatDownloadCount(count: number): string`
  - `isTrackableGitHubAssetUrl(url: string | undefined): url is string`

- [ ] **Step 1: Write the failing unit tests in `src/apkRelease.test.ts`**

```ts
import { describe, expect, it } from 'vitest'
import {
  aggregateApkDownloads,
  extractSha256FromRelease,
  findLatestApkRelease,
  formatApkSize,
  formatDownloadCount,
  isTrackableGitHubAssetUrl,
} from './apkRelease'
import type { GitHubReleaseResponse } from './apkRelease'

describe('apkRelease download tracking helpers', () => {
  const sampleReleases: GitHubReleaseResponse[] = [
    {
      tag_name: 'v0.1.0-beta.10',
      draft: true,
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.10',
      published_at: '2027-01-03T00:00:00Z',
      assets: [{ name: 'terminote-android.apk', download_count: 99 }],
    },
    {
      tag_name: 'v0.1.0-beta.9',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
      published_at: '2027-01-02T00:00:00Z',
      assets: [
        {
          name: 'terminote-android.apk',
          browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
          size: 261054,
          download_count: 14,
        },
        {
          name: 'terminote-v0.1.0-beta.9.apk',
          browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-v0.1.0-beta.9.apk',
          size: 261054,
          download_count: 3,
        },
        {
          name: 'SHA256SUMS.txt',
          browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/SHA256SUMS.txt',
          download_count: 50,
        },
      ],
    },
    {
      tag_name: 'v0.1.0-beta.8',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8',
      published_at: '2027-01-01T00:00:00Z',
      assets: [
        {
          name: 'terminote-android.apk',
          browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.8/terminote-android.apk',
          download_count: 25,
        },
      ],
    },
    {
      tag_name: 'v0.1.0-beta.1',
      html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.1',
      published_at: '2026-12-20T00:00:00Z',
      assets: [],
    },
  ]

  it('aggregates .apk download counts across non-draft releases while ignoring non-APK assets', () => {
    const stats = aggregateApkDownloads(sampleReleases, 1798850000000)
    expect(stats).toEqual({
      totalDownloads: 42,
      latestVersion: '0.1.0-beta.9',
      latestDownloads: 17,
      releasesWithApk: 2,
      breakdown: [
        {
          version: '0.1.0-beta.9',
          tag: 'v0.1.0-beta.9',
          downloads: 17,
          publishedAt: '2027-01-02',
          releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
        },
        {
          version: '0.1.0-beta.8',
          tag: 'v0.1.0-beta.8',
          downloads: 25,
          publishedAt: '2027-01-01',
          releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8',
        },
      ],
      updatedAt: 1798850000000,
    })
  })

  it('handles empty or malformed download_count values safely', () => {
    const stats = aggregateApkDownloads([
      {
        tag_name: 'v0.1.0-beta.9',
        assets: [{ name: 'terminote-android.apk', download_count: -5 }],
      },
      {
        tag_name: 'v0.1.0-beta.8',
        assets: [{ name: 'terminote-android.apk' }],
      },
    ], 100)
    expect(stats.totalDownloads).toBe(0)
    expect(stats.latestDownloads).toBe(0)
    expect(stats.releasesWithApk).toBe(2)
  })

  it('finds latest non-draft release preferring terminote-android.apk', () => {
    const found = findLatestApkRelease(sampleReleases)
    expect(found?.release.tag_name).toBe('v0.1.0-beta.9')
    expect(found?.asset.name).toBe('terminote-android.apk')
    expect(findLatestApkRelease([])).toBeNull()
  })

  it('formats download counts and validates trackable GitHub release APK URLs', () => {
    expect(formatDownloadCount(0)).toBe('0')
    expect(formatDownloadCount(1234)).toBe('1,234')
    expect(formatDownloadCount(-3)).toBe('0')
    expect(formatApkSize(261054)).toBe('255 KB')
    expect(extractSha256FromRelease({ digest: `sha256:${'a'.repeat(64)}` })).toBe('a'.repeat(64))

    expect(
      isTrackableGitHubAssetUrl(
        'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
      ),
    ).toBe(true)
    expect(
      isTrackableGitHubAssetUrl('https://syntaxboybe.github.io/terminote/terminote-android.apk'),
    ).toBe(false)
    expect(
      isTrackableGitHubAssetUrl('https://evil.example.com/terminote-android.apk'),
    ).toBe(false)
    expect(isTrackableGitHubAssetUrl(undefined)).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./node_modules/.bin/vitest run src/apkRelease.test.ts`
Expected: FAIL because `aggregateApkDownloads`, `findLatestApkRelease`, `formatDownloadCount`, and `isTrackableGitHubAssetUrl` are not exported yet.

- [ ] **Step 3: Implement helpers in `src/apkRelease.ts`**

Add `GITHUB_RELEASES_API`, `APK_STATS_STORAGE_KEY`, `download_count?: number`, `draft?: boolean`, `ApkVersionDownload`, `ApkDownloadStats`, `findLatestApkRelease`, `aggregateApkDownloads`, `formatDownloadCount`, and `isTrackableGitHubAssetUrl` to `src/apkRelease.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `./node_modules/.bin/vitest run src/apkRelease.test.ts`
Expected: PASS (all tests green).

---

### Task 2: Live Download Stats & Pages Click Counting on `/download.html` (`src/DownloadPage.tsx`, `src/download.css`)

**Files:**
- Modify: `src/DownloadPage.tsx`
- Modify: `src/download.css`
- Modify: `src/DownloadPage.test.tsx`

**Interfaces:**
- Consumes: `GITHUB_RELEASES_API`, `APK_STATS_STORAGE_KEY`, `ApkDownloadStats`, `aggregateApkDownloads`, `findLatestApkRelease`, `formatDownloadCount`, `isTrackableGitHubAssetUrl` from `./apkRelease`.
- Produces: Updated `DownloadPage` rendering live download badge, `Downloads` metadata row with expandable `[by version]` breakdown, `localStorage` fallback, and deduplicated `no-cors` GitHub asset tracking on `[download apk]` clicks only.

- [ ] **Step 1: Add failing tests in `src/DownloadPage.test.tsx`**

Update the GitHub fetch test to respond with an array of releases (matching `/releases?per_page=100`), and add tests covering:
1. Live download total badge (`42 DOWNLOADS`), `Downloads` metadata row (`42 total · 17 on v0.1.0-beta.9`), and `[by version]` breakdown toggle expanding per-version counts.
2. Offline / rate-limit fallback reading cached `terminote.apk-stats.v1` from `localStorage`.
3. Clicking `[download apk]` fires `fetch(mirrorUrl, { mode: 'no-cors', keepalive: true, cache: 'no-store' })` once per session and optimistically increments total count; clicking `[github mirror]` does NOT fire a duplicate background fetch.
4. `axe-core` audit passes with 0 violations when download stats and breakdown are visible.

- [ ] **Step 2: Run test to verify it fails**

Run: `./node_modules/.bin/vitest run src/DownloadPage.test.tsx`
Expected: FAIL on new stats & beacon assertions.

- [ ] **Step 3: Implement changes in `src/DownloadPage.tsx` and `src/download.css`**

- Switch remote fetch to `GITHUB_RELEASES_API` (`https://api.github.com/repos/syntaxboybe/terminote/releases?per_page=100`), handling array responses via `findLatestApkRelease` and `aggregateApkDownloads` (and defensively handling a single release object if passed by an older mock).
- Hydrate initial `downloadStats` state from `localStorage.getItem(APK_STATS_STORAGE_KEY)` with schema validation; persist fresh/optimistic stats back to `localStorage`.
- Add `handlePrimaryDownloadClick` (fires guarded `no-cors` `keepalive` beacon to `release.mirrorUrl` when trackable and distinct from `release.apkUrl`, plus guarded optimistic `+1`) and `handleMirrorDownloadClick` (guarded optimistic `+1` only, zero extra fetch).
- Render `<N> DOWNLOADS` badge pill when `downloadStats` is present, `Downloads` cell in `.dl-meta-grid` with `[by version]` toggle button when `downloadStats.breakdown.length > 1`, and flat bordered breakdown list in `src/download.css`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `./node_modules/.bin/vitest run src/DownloadPage.test.tsx`
Expected: PASS (all tests green including axe-core).

---

### Task 3: Prefer GitHub Release Asset URL in In-App Android Updater (`src/mobileUpdate.ts`)

**Files:**
- Modify: `src/mobileUpdate.ts`
- Modify: `src/mobileUpdate.test.ts`

**Interfaces:**
- Consumes: `RemoteApkManifest` (`apkUrl`, `mirrorUrl`).
- Produces: `parseManifestPayload` choosing trusted `mirrorUrl` first so native Android `HttpURLConnection` in-app updates increment GitHub Releases `download_count` automatically, falling back to trusted `apkUrl`.

- [ ] **Step 1: Add failing test in `src/mobileUpdate.test.ts`**

Add assertion that when a manifest supplies both trusted `apkUrl` (GitHub Pages) and trusted `mirrorUrl` (GitHub Releases), `checkForApkUpdate` selects `mirrorUrl` for `update.apkUrl`, and still falls back to `apkUrl` when `mirrorUrl` is omitted or untrusted.

- [ ] **Step 2: Run test to verify it fails**

Run: `./node_modules/.bin/vitest run src/mobileUpdate.test.ts`
Expected: FAIL because `apkUrl` is currently preferred over `mirrorUrl`.

- [ ] **Step 3: Update `parseManifestPayload` in `src/mobileUpdate.ts`**

Swap priority to check `raw.mirrorUrl` first, then `raw.apkUrl`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `./node_modules/.bin/vitest run src/mobileUpdate.test.ts`
Expected: PASS.

---

### Task 4: README Download Badge & Terminal Stats CLI (`README.md`, `scripts/apk-stats.mjs`, `package.json`)

**Files:**
- Create: `scripts/apk-stats.mjs`
- Modify: `package.json`
- Modify: `README.md`

**Interfaces:**
- Produces:
  - `node scripts/apk-stats.mjs` (and `--json` mode) querying GitHub Releases API and printing per-version + all-time APK download counts.
  - `"apk:stats": "node scripts/apk-stats.mjs"` in `package.json`.
  - Live Shields.io download badge in `README.md`.

- [ ] **Step 1: Create `scripts/apk-stats.mjs` and wire `package.json` + `README.md`**

Implement zero-dependency ESM script fetching `https://api.github.com/repos/syntaxboybe/terminote/releases?per_page=100` (with optional `GITHUB_TOKEN`/`GH_TOKEN` Authorization header), aggregating `.apk` `download_count` across non-draft releases, printing clean aligned terminal output or JSON with `--json`. Add Shields.io badge next to Android APK badge in `README.md`.

- [ ] **Step 2: Smoke-test CLI against live GitHub API**

Run: `node scripts/apk-stats.mjs` and `node scripts/apk-stats.mjs --json`
Expected: Clean table showing `v0.1.0-beta.9`, `v0.1.0-beta.8`, and total APK downloads, exit code 0.

---

### Task 5: Full Verification Suite

**Files:**
- Verify all touched files + full project test & build pipeline.

- [ ] **Step 1: Run lint, version check, typecheck, build, unit tests, and Playwright E2E**

Run:
```bash
node scripts/sync-version.mjs --check \
  && ./node_modules/.bin/oxlint \
  && ./node_modules/.bin/tsc -b \
  && ./node_modules/.bin/vite build \
  && ./node_modules/.bin/vitest run src mcp \
  && XDG_CONFIG_HOME=/tmp XDG_CACHE_HOME=/tmp ./node_modules/.bin/playwright test
```
Expected: All checks exit 0 with zero errors or regressions.
