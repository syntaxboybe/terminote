import { GITHUB_APK_LATEST_URL, GITHUB_RELEASES_URL } from './nativeBridge'
import { APP_VERSION } from './version'

export const PAGES_APK_URL = 'https://syntaxboybe.github.io/terminote/terminote-android.apk'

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
}

export type GitHubReleaseResponse = {
  tag_name?: string
  html_url?: string
  published_at?: string
  body?: string
  assets?: GitHubReleaseAsset[]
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
