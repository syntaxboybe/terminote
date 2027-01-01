import { useEffect, useMemo, useState } from 'react'
import BrandLogo from './BrandLogo'
import { GITHUB_APK_LATEST_URL, GITHUB_PAGES_DOWNLOAD_URL, GITHUB_RELEASES_URL } from './nativeBridge'
import { buildQrPathData, encodeQrMatrix } from './qr'
import { APP_VERSION } from './version'

export type ApkReleaseMetadata = {
  version: string
  packageId: string
  minAndroid: string
  fileName: string
  apkUrl: string
  releaseUrl: string
  sizeBytes: number
  sha256: string
  publishedAt: string
}

export const DEFAULT_RELEASE_METADATA: ApkReleaseMetadata = {
  version: APP_VERSION,
  packageId: 'com.syntaxboybe.terminote',
  minAndroid: 'Android 7.0+ (API 24)',
  fileName: 'terminote-android.apk',
  apkUrl: GITHUB_APK_LATEST_URL,
  releaseUrl: GITHUB_RELEASES_URL,
  sizeBytes: 0,
  sha256: '',
  publishedAt: '',
}

const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/syntaxboybe/terminote/releases/latest'

type GitHubReleaseAsset = {
  name?: string
  browser_download_url?: string
  size?: number
  digest?: string
}

type GitHubReleaseResponse = {
  tag_name?: string
  html_url?: string
  published_at?: string
  body?: string
  assets?: GitHubReleaseAsset[]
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

type DownloadPageProps = {
  initialMetadata?: Partial<ApkReleaseMetadata>
  disableRemoteFetch?: boolean
  pageUrl?: string
}

export default function DownloadPage({
  initialMetadata,
  disableRemoteFetch = false,
  pageUrl,
}: DownloadPageProps) {
  const [release, setRelease] = useState<ApkReleaseMetadata>(() => ({
    ...DEFAULT_RELEASE_METADATA,
    ...initialMetadata,
  }))
  const [qrMode, setQrMode] = useState<'apk' | 'page'>('apk')
  const [copiedField, setCopiedField] = useState<'sha256' | 'url' | null>(null)

  const resolvedPageUrl = useMemo(() => {
    if (pageUrl) return pageUrl
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
      const url = new URL(window.location.href)
      url.hash = ''
      url.search = ''
      return url.toString()
    }
    return GITHUB_PAGES_DOWNLOAD_URL
  }, [pageUrl])

  useEffect(() => {
    if (disableRemoteFetch || typeof fetch !== 'function') return
    let cancelled = false

    async function hydrateReleaseMetadata() {
      // 1. Load baked release manifest from public/apk-release.json
      try {
        const base = import.meta.env.BASE_URL || './'
        const manifestUrl = `${base.endsWith('/') ? base : `${base}/`}apk-release.json`
        const localRes = await fetch(manifestUrl, { cache: 'no-cache' })
        if (localRes.ok) {
          const data = (await localRes.json()) as Partial<ApkReleaseMetadata>
          if (!cancelled) {
            setRelease((curr) => ({ ...curr, ...data }))
          }
        }
      } catch {
        // Offline or manifest absent — keep defaults.
      }

      // 2. Hydrate live latest release metadata from GitHub Releases API
      try {
        const ghRes = await fetch(GITHUB_LATEST_RELEASE_API, {
          headers: { Accept: 'application/vnd.github+json' },
        })
        if (!ghRes.ok) return
        const gh = (await ghRes.json()) as GitHubReleaseResponse
        const apkAsset = gh.assets?.find((item) => item.name === 'terminote-android.apk')
          ?? gh.assets?.find((item) => item.name?.endsWith('.apk'))
        if (!apkAsset?.browser_download_url || cancelled) return

        const sha256 = extractSha256FromRelease(apkAsset, gh.body)
        const version = gh.tag_name ? gh.tag_name.replace(/^v/i, '') : undefined
        setRelease((curr) => ({
          ...curr,
          version: version || curr.version,
          fileName: apkAsset.name || curr.fileName,
          apkUrl: apkAsset.browser_download_url || curr.apkUrl,
          releaseUrl: gh.html_url || curr.releaseUrl,
          sizeBytes: typeof apkAsset.size === 'number' && apkAsset.size > 0 ? apkAsset.size : curr.sizeBytes,
          sha256: sha256 || curr.sha256,
          publishedAt: gh.published_at ? gh.published_at.slice(0, 10) : curr.publishedAt,
        }))
      } catch {
        // Offline or API rate-limited — baked metadata remains active.
      }
    }

    void hydrateReleaseMetadata()
    return () => { cancelled = true }
  }, [disableRemoteFetch])

  const qrTargetUrl = qrMode === 'apk' ? release.apkUrl : resolvedPageUrl

  const qrGraphic = useMemo(() => {
    const quietZone = 4
    try {
      const matrix = encodeQrMatrix(qrTargetUrl)
      return {
        url: qrTargetUrl,
        viewSize: matrix.size + quietZone * 2,
        pathData: buildQrPathData(matrix, quietZone),
        version: matrix.version,
      }
    } catch {
      const fallback = encodeQrMatrix(GITHUB_PAGES_DOWNLOAD_URL)
      return {
        url: GITHUB_PAGES_DOWNLOAD_URL,
        viewSize: fallback.size + quietZone * 2,
        pathData: buildQrPathData(fallback, quietZone),
        version: fallback.version,
      }
    }
  }, [qrTargetUrl])

  async function copyText(value: string, field: 'sha256' | 'url') {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value)
      setCopiedField(field)
      window.setTimeout(() => setCopiedField((curr) => (curr === field ? null : curr)), 1800)
    } catch {
      // Ignore clipboard error.
    }
  }

  const webAppHref = import.meta.env.BASE_URL || './'

  return (
    <div className="dl-page">
      <header className="dl-header">
        <a className="dl-brand" href={webAppHref} aria-label="Open Terminote web app">
          <BrandLogo />
          <span>terminote</span>
        </a>
        <nav className="dl-nav" aria-label="Download page links">
          <a className="dl-nav-link" href={webAppHref}>[open web app]</a>
          <a
            className="dl-nav-link"
            href="https://github.com/syntaxboybe/terminote"
            target="_blank"
            rel="noopener noreferrer"
          >
            [github]
          </a>
        </nav>
      </header>

      <main className="dl-main">
        <div className="dl-grid">
          <section className="dl-hero" aria-labelledby="dl-title">
            <div className="dl-badges">
              <span className="dl-badge dl-badge-accent">ANDROID APK</span>
              <span className="dl-badge">{`v${release.version}`}</span>
              <span className="dl-badge">100% OFFLINE</span>
            </div>

            <h1 id="dl-title">Terminote for Android</h1>
            <p className="dl-lead">
              Install the standalone offline Android APK with thumb-zone mobile navigation, dashed folder trees,
              Markdown quick-insert editor, Kanban board, and adaptive slide presentations—no browser bar required.
            </p>

            <div className="dl-cta-row">
              <a
                className="dl-primary-btn"
                href={release.apkUrl}
                download={release.fileName}
              >
                {`[download apk · v${release.version}]`}
              </a>
              <a
                className="dl-secondary-btn"
                href={release.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                [all releases]
              </a>
            </div>

            <dl className="dl-meta-grid" aria-label="APK package details">
              <div>
                <dt>Package</dt>
                <dd>{release.packageId}</dd>
              </div>
              <div>
                <dt>Requires</dt>
                <dd>{release.minAndroid}</dd>
              </div>
              <div>
                <dt>File</dt>
                <dd>{release.fileName}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatApkSize(release.sizeBytes)}</dd>
              </div>
            </dl>

            {release.sha256 && (
              <div className="dl-checksum">
                <div className="dl-checksum-head">
                  <span>SHA-256 CHECKSUM</span>
                  <button
                    type="button"
                    className="dl-copy-btn"
                    aria-label="Copy SHA-256 checksum"
                    onClick={() => void copyText(release.sha256, 'sha256')}
                  >
                    {copiedField === 'sha256' ? '[copied]' : '[copy sha256]'}
                  </button>
                </div>
                <code>{release.sha256}</code>
              </div>
            )}

            <section className="dl-steps" aria-labelledby="dl-install-heading">
              <h2 id="dl-install-heading">Install on Android</h2>
              <ol>
                <li>
                  <strong>Get the APK:</strong> Scan the QR code with your phone camera, or tap{' '}
                  <code>[download apk]</code> directly on your Android device.
                </li>
                <li>
                  <strong>Allow install:</strong> Open <code>{release.fileName}</code> from your notifications or
                  Files app, and enable <em>Install unknown apps</em> if Android prompts you.
                </li>
                <li>
                  <strong>Write offline:</strong> Launch Terminote from your home screen—all notes, folders, images,
                  and exports work 100% locally.
                </li>
              </ol>
            </section>
          </section>

          <aside className="dl-qr-card" aria-labelledby="dl-qr-heading">
            <div className="dl-qr-head">
              <h2 id="dl-qr-heading">Scan to Download</h2>
              <div className="dl-qr-tabs" role="tablist" aria-label="QR code target">
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrMode === 'apk'}
                  className={qrMode === 'apk' ? 'active' : undefined}
                  onClick={() => setQrMode('apk')}
                >
                  [direct apk]
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrMode === 'page'}
                  className={qrMode === 'page' ? 'active' : undefined}
                  onClick={() => setQrMode('page')}
                >
                  [download page]
                </button>
              </div>
            </div>

            <div className="dl-qr-frame">
              <svg
                className="dl-qr-svg"
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${qrGraphic.viewSize} ${qrGraphic.viewSize}`}
                role="img"
                aria-label={
                  qrMode === 'apk'
                    ? `QR code to download Terminote APK v${release.version}`
                    : 'QR code to open Terminote Android download page'
                }
                shapeRendering="crispEdges"
              >
                <rect width={qrGraphic.viewSize} height={qrGraphic.viewSize} fill="#ffffff" />
                <path d={qrGraphic.pathData} fill="#090d0b" />
              </svg>
            </div>

            <p className="dl-qr-caption">
              {qrMode === 'apk'
                ? 'Point your Android camera here to download terminote-android.apk immediately.'
                : 'Point your phone camera here to open this download page on mobile.'}
            </p>

            <div className="dl-qr-url-box">
              <code title={qrGraphic.url}>{qrGraphic.url}</code>
              <button
                type="button"
                className="dl-copy-btn"
                aria-label="Copy QR target URL"
                onClick={() => void copyText(qrGraphic.url, 'url')}
              >
                {copiedField === 'url' ? '[copied]' : '[copy url]'}
              </button>
            </div>
          </aside>
        </div>
      </main>

      <footer className="dl-footer">
        <span>{`Terminote v${release.version} · Open-source MIT · Local-first Markdown`}</span>
      </footer>
    </div>
  )
}
