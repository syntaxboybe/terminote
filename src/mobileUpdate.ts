import { fetchNativeUpdateManifest, GITHUB_PAGES_DOWNLOAD_URL } from './nativeBridge'

export const APK_MANIFEST_URL = 'https://syntaxboybe.github.io/terminote/apk-release.json'
const TRUSTED_APK_PREFIXES = [
  'https://syntaxboybe.github.io/terminote/',
  'https://github.com/syntaxboybe/terminote/',
] as const

const DISMISSED_UPDATE_SESSION_KEY = 'terminote.dismissed-update.v1'
const DEFAULT_UPDATE_FETCH_TIMEOUT_MS = 8000

export type RemoteApkManifest = {
  readonly version: string
  readonly buildId?: string
  readonly apkUrl: string
  readonly mirrorUrl?: string
  readonly releaseUrl?: string
  readonly sizeBytes?: number
  readonly sha256?: string
  readonly publishedAt?: string
}

export type AvailableMobileUpdate = {
  readonly kind: 'apk' | 'pwa'
  readonly key: string
  readonly version: string
  readonly buildId?: string
  readonly apkUrl?: string
  readonly sha256?: string
  readonly sizeBytes?: number
  readonly downloadPageUrl: string
}

export type ApkUpdateErrorReason = 'offline' | 'timeout' | 'network' | 'invalid'

export type ApkUpdateCheckResult =
  | { ok: true; update: AvailableMobileUpdate | null }
  | { ok: false; reason: ApkUpdateErrorReason }

export function isTrustedApkUrl(url: string): boolean {
  return TRUSTED_APK_PREFIXES.some((prefix) => url.startsWith(prefix)) && url.endsWith('.apk')
}

export function isNewerApkRelease(
  currentVersion: string,
  currentBuildId: string,
  remote: Pick<RemoteApkManifest, 'version' | 'buildId'>,
): boolean {
  const remoteVer = remote.version?.trim()
  if (!remoteVer) return false
  if (remoteVer !== currentVersion.trim()) return true
  const remoteBuild = remote.buildId?.trim()
  const localBuild = currentBuildId?.trim()
  if (remoteBuild && localBuild && localBuild !== 'dev' && remoteBuild !== localBuild) {
    return true
  }
  return false
}

export function isUpdateDismissed(key: string): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_UPDATE_SESSION_KEY) === key
  } catch {
    return false
  }
}

export function dismissUpdateKey(key: string): void {
  try {
    sessionStorage.setItem(DISMISSED_UPDATE_SESSION_KEY, key)
  } catch {
    // Ignore storage restriction.
  }
}

function parseManifestPayload(
  raw: Partial<RemoteApkManifest>,
  currentVersion: string,
  currentBuildId: string,
): ApkUpdateCheckResult {
  if (typeof raw.version !== 'string' || !raw.version.trim()) return { ok: false, reason: 'invalid' }
  const candidateUrl = typeof raw.apkUrl === 'string' && isTrustedApkUrl(raw.apkUrl)
    ? raw.apkUrl
    : typeof raw.mirrorUrl === 'string' && isTrustedApkUrl(raw.mirrorUrl)
      ? raw.mirrorUrl
      : ''
  if (!candidateUrl) return { ok: false, reason: 'invalid' }

  if (!isNewerApkRelease(currentVersion, currentBuildId, { version: raw.version, buildId: raw.buildId })) {
    return { ok: true, update: null }
  }

  const sha256 = typeof raw.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(raw.sha256) ? raw.sha256.toLowerCase() : ''
  const buildId = typeof raw.buildId === 'string' && raw.buildId.trim() ? raw.buildId.trim() : undefined
  return {
    ok: true,
    update: {
      kind: 'apk',
      key: `apk:${raw.version.trim()}:${buildId ?? sha256.slice(0, 12)}`,
      version: raw.version.trim(),
      buildId,
      apkUrl: candidateUrl,
      sha256,
      sizeBytes: typeof raw.sizeBytes === 'number' && raw.sizeBytes > 0 ? raw.sizeBytes : undefined,
      downloadPageUrl: GITHUB_PAGES_DOWNLOAD_URL,
    },
  }
}

async function fetchJsonWithTimeout(
  fetcher: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<{ ok: true; data: Partial<RemoteApkManifest> } | { ok: false; reason: ApkUpdateErrorReason }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const res = await fetcher(url, {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!res.ok) return { ok: false, reason: 'network' }
    const data = (await res.json()) as Partial<RemoteApkManifest>
    return { ok: true, data }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { ok: false, reason: 'timeout' }
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, reason: 'timeout' }
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, reason: 'offline' }
    }
    return { ok: false, reason: 'network' }
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer)
  }
}

export async function checkForApkUpdate(options: {
  currentVersion: string
  currentBuildId: string
  manifestUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
  nativeFetchImpl?: (url: string) => string | null
}): Promise<ApkUpdateCheckResult> {
  const fetcher = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined)
  const nativeFetcher = options.nativeFetchImpl ?? fetchNativeUpdateManifest
  const timeoutMs = options.timeoutMs ?? DEFAULT_UPDATE_FETCH_TIMEOUT_MS
  const baseUrl = options.manifestUrl ?? APK_MANIFEST_URL
  const sep = baseUrl.includes('?') ? '&' : '?'

  let lastReason: ApkUpdateErrorReason = 'network'

  // Try WebView fetch with timeout + 1 automatic retry to recover from stale resumed TCP/HTTP2 sockets
  if (fetcher) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const requestUrl = `${baseUrl}${sep}t=${Date.now()}`
      const fetched = await fetchJsonWithTimeout(fetcher, requestUrl, timeoutMs)
      if (fetched.ok) {
        return parseManifestPayload(fetched.data, options.currentVersion, options.currentBuildId)
      }
      lastReason = fetched.reason
      if (fetched.reason === 'offline') break
    }
  }

  // Fallback to native Android HttpURLConnection (bypasses WebView socket pool / CORS / stale navigator.onLine)
  try {
    const nativeBody = nativeFetcher(`${baseUrl}${sep}t=${Date.now()}`)
    if (nativeBody) {
      const parsed = JSON.parse(nativeBody) as Partial<RemoteApkManifest>
      return parseManifestPayload(parsed, options.currentVersion, options.currentBuildId)
    }
  } catch {
    // Keep previous failure reason.
  }

  return { ok: false, reason: lastReason }
}
