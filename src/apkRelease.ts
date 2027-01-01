import { GITHUB_APK_LATEST_URL, GITHUB_RELEASES_URL } from './nativeBridge'
import { APP_VERSION } from './version'

export const PAGES_APK_URL = 'https://syntaxboybe.github.io/terminote/terminote-android.apk'
export const GITHUB_RELEASES_API = 'https://api.github.com/repos/syntaxboybe/terminote/releases?per_page=100'
export const APK_STATS_STORAGE_KEY = 'terminote.apk-stats.v1'

const TRACKABLE_GITHUB_RELEASE_PREFIX = 'https://github.com/syntaxboybe/terminote/releases/'
const NUMBER_FORMATTER = new Intl.NumberFormat('en-US')

export type ApkReleaseMetadata = {
  version: string
  packageId: string
  minAndroid: string
  fileName: string
  apkUrl: string
  mirrorUrl?: string
  releaseUrl: string
  sizeBytes: number
  sha256: string
  publishedAt: string
}

export type GitHubReleaseAsset = {
  name?: string
  browser_download_url?: string
  size?: number
  digest?: string
  download_count?: number
}

export type GitHubReleaseResponse = {
  tag_name?: string
  draft?: boolean
  html_url?: string
  published_at?: string
  body?: string
  assets?: GitHubReleaseAsset[]
}

export type ApkVersionDownload = {
  readonly version: string
  readonly tag: string
  readonly downloads: number
  readonly publishedAt: string
  readonly releaseUrl: string
}

export type ApkDownloadStats = {
  readonly totalDownloads: number
  readonly latestVersion: string
  readonly latestDownloads: number
  readonly releasesWithApk: number
  readonly breakdown: readonly ApkVersionDownload[]
  readonly updatedAt: number
}

export const DEFAULT_RELEASE_METADATA: ApkReleaseMetadata = {
  version: APP_VERSION,
  packageId: 'com.syntaxboybe.terminote',
  minAndroid: 'Android 7.0+ (API 24)',
  fileName: 'terminote-android.apk',
  apkUrl: PAGES_APK_URL,
  mirrorUrl: GITHUB_APK_LATEST_URL,
  releaseUrl: GITHUB_RELEASES_URL,
  sizeBytes: 0,
  sha256: '',
  publishedAt: '',
}

export function formatApkSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Latest build'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatDownloadCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0'
  return NUMBER_FORMATTER.format(Math.floor(count))
}

export function isTrackableGitHubAssetUrl(url: string | undefined): url is string {
  if (typeof url !== 'string') return false
  return url.startsWith(TRACKABLE_GITHUB_RELEASE_PREFIX) && /\.apk$/i.test(url)
}

function isApkAsset(asset: GitHubReleaseAsset): boolean {
  return typeof asset.name === 'string' && /\.apk$/i.test(asset.name)
}

function sanitizeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

export function findLatestApkRelease(
  releases: readonly GitHubReleaseResponse[],
): { release: GitHubReleaseResponse; asset: GitHubReleaseAsset } | null {
  for (const release of releases) {
    if (release.draft) continue
    const assets = Array.isArray(release.assets) ? release.assets : []
    const asset =
      assets.find((item) => item.name === 'terminote-android.apk') ?? assets.find(isApkAsset)
    if (asset) return { release, asset }
  }
  return null
}

export function aggregateApkDownloads(
  releases: readonly GitHubReleaseResponse[],
  now: number = Date.now(),
): ApkDownloadStats {
  const breakdown: ApkVersionDownload[] = []
  let totalDownloads = 0

  for (const release of releases) {
    if (release.draft) continue
    const assets = Array.isArray(release.assets) ? release.assets : []
    const apkAssets = assets.filter(isApkAsset)
    if (apkAssets.length === 0) continue

    const downloads = apkAssets.reduce((sum, asset) => sum + sanitizeCount(asset.download_count), 0)
    const tag = typeof release.tag_name === 'string' && release.tag_name.trim() ? release.tag_name.trim() : 'unknown'
    const version = tag.replace(/^v/i, '')
    const publishedAt = typeof release.published_at === 'string' ? release.published_at.slice(0, 10) : ''
    const releaseUrl =
      typeof release.html_url === 'string' && release.html_url.trim()
        ? release.html_url.trim()
        : GITHUB_RELEASES_URL

    totalDownloads += downloads
    breakdown.push({
      version,
      tag,
      downloads,
      publishedAt,
      releaseUrl,
    })
  }

  const latest = breakdown[0]
  return {
    totalDownloads,
    latestVersion: latest?.version ?? APP_VERSION,
    latestDownloads: latest?.downloads ?? 0,
    releasesWithApk: breakdown.length,
    breakdown,
    updatedAt: now,
  }
}

export function extractSha256FromRelease(asset?: GitHubReleaseAsset, body?: string): string {
  if (asset?.digest) {
    const match = asset.digest.match(/sha256:([a-f0-9]{64})/i)
    if (match) return match[1].toLowerCase()
  }
  if (body) {
    const match = body.match(/\b([a-f0-9]{64})\b/i)
    if (match) return match[1].toLowerCase()
  }
  return ''
}
