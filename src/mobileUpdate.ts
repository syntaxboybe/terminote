import { GITHUB_PAGES_DOWNLOAD_URL } from './nativeBridge'

export const APK_MANIFEST_URL = 'https://syntaxboybe.github.io/terminote/apk-release.json'
const TRUSTED_APK_PREFIXES = [
  'https://syntaxboybe.github.io/terminote/',
  'https://github.com/syntaxboybe/terminote/',
] as const

const DISMISSED_UPDATE_SESSION_KEY = 'terminote.dismissed-update.v1'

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

export async function checkForApkUpdate(options: {
  currentVersion: string
  currentBuildId: string
  manifestUrl?: string
  fetchImpl?: typeof fetch
}): Promise<{ ok: true; update: AvailableMobileUpdate | null } | { ok: false }> {
  const fetcher = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined)
  if (!fetcher) return { ok: false }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false }

  const baseUrl = options.manifestUrl ?? APK_MANIFEST_URL
  const sep = baseUrl.includes('?') ? '&' : '?'
  try {
    const res = await fetcher(`${baseUrl}${sep}t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return { ok: false }
    const raw = (await res.json()) as Partial<RemoteApkManifest>
    if (typeof raw.version !== 'string' || !raw.version.trim()) return { ok: false }
    const candidateUrl = typeof raw.apkUrl === 'string' && isTrustedApkUrl(raw.apkUrl)
      ? raw.apkUrl
      : typeof raw.mirrorUrl === 'string' && isTrustedApkUrl(raw.mirrorUrl)
        ? raw.mirrorUrl
        : ''
    if (!candidateUrl) return { ok: false }

    if (!isNewerApkRelease(options.currentVersion, options.currentBuildId, { version: raw.version, buildId: raw.buildId })) {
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
  } catch {
    return { ok: false }
  }
}
