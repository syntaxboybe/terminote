#!/usr/bin/env node
/**
 * Fetches Android APK download counts across all GitHub Releases.
 * Usage:
 *   node scripts/apk-stats.mjs
 *   node scripts/apk-stats.mjs --json
 */

const REPO = process.env.TERMINOTE_GITHUB_REPO || 'syntaxboybe/terminote'
const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=100`
const AS_JSON = process.argv.includes('--json')

function sanitizeCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function aggregate(releases) {
  const breakdown = []
  let totalDownloads = 0

  for (const release of releases) {
    if (release?.draft) continue
    const assets = Array.isArray(release?.assets) ? release.assets : []
    const apkAssets = assets.filter((asset) => typeof asset?.name === 'string' && /\.apk$/i.test(asset.name))
    if (apkAssets.length === 0) continue

    const downloads = apkAssets.reduce((sum, asset) => sum + sanitizeCount(asset.download_count), 0)
    const tag = typeof release.tag_name === 'string' && release.tag_name.trim() ? release.tag_name.trim() : 'unknown'
    totalDownloads += downloads
    breakdown.push({
      tag,
      version: tag.replace(/^v/i, ''),
      publishedAt: typeof release.published_at === 'string' ? release.published_at.slice(0, 10) : '',
      downloads,
      assets: apkAssets.map((asset) => ({
        name: asset.name,
        downloads: sanitizeCount(asset.download_count),
      })),
    })
  }

  return {
    repo: REPO,
    totalDownloads,
    releasesWithApk: breakdown.length,
    latestTag: breakdown[0]?.tag ?? null,
    latestDownloads: breakdown[0]?.downloads ?? 0,
    breakdown,
  }
}

async function main() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'terminote-apk-stats',
  }
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(API_URL, { headers })
  if (!res.ok) {
    console.error(`GitHub API error: HTTP ${res.status} (${res.statusText})`)
    process.exit(1)
  }

  const releases = await res.json()
  if (!Array.isArray(releases)) {
    console.error('Unexpected GitHub API payload (expected release array).')
    process.exit(1)
  }

  const stats = aggregate(releases)
  if (AS_JSON) {
    console.log(JSON.stringify(stats, null, 2))
    return
  }

  const fmt = new Intl.NumberFormat('en-US')
  console.log(`Terminote Android APK Downloads (${stats.repo})`)
  console.log('------------------------------------------------')
  if (stats.breakdown.length === 0) {
    console.log('No published APK releases found.')
    return
  }
  for (const row of stats.breakdown) {
    const tagCol = row.tag.padEnd(18)
    const dateCol = (row.publishedAt || '—').padEnd(12)
    const countCol = fmt.format(row.downloads).padStart(8)
    console.log(`${tagCol} ${dateCol} ${countCol}`)
  }
  console.log('------------------------------------------------')
  console.log(`${'TOTAL'.padEnd(31)} ${fmt.format(stats.totalDownloads).padStart(8)}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
