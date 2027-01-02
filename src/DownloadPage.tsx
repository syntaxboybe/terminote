import { useEffect, useMemo, useRef, useState } from 'react'
import {
  aggregateApkDownloads,
  APK_STATS_STORAGE_KEY,
  DEFAULT_RELEASE_METADATA,
  extractSha256FromRelease,
  findLatestApkRelease,
  formatApkSize,
  formatDownloadCount,
  GITHUB_RELEASES_API,
  isTrackableGitHubAssetUrl,
  PAGES_APK_URL,
} from './apkRelease'
import type { ApkDownloadStats, ApkReleaseMetadata, GitHubReleaseResponse } from './apkRelease'
import BrandLogo from './BrandLogo'
import { syncThemeFavicon, THEME_LOGO_COLORS } from './brandLogoTheme'
import type { ThemeId } from './brandLogoTheme'
import { GITHUB_APK_LATEST_URL, GITHUB_PAGES_DOWNLOAD_URL } from './nativeBridge'
import { buildQrPathData, encodeQrMatrix } from './qr'

const THEME_KEY = 'terminote.theme.v1'

const DOWNLOAD_THEMES: ReadonlyArray<{ value: ThemeId; label: string }> = [
  { value: 'terminal', label: 'Terminal' },
  { value: 'catppuccin-mocha', label: 'Catppuccin · Mocha' },
  { value: 'catppuccin-latte', label: 'Catppuccin · Latte' },
  { value: 'rose-pine', label: 'Rosé Pine · Dark' },
  { value: 'rose-pine-dawn', label: 'Rosé Pine · Dawn' },
  { value: 'nord', label: 'Nord' },
  { value: 'dracula', label: 'Dracula' },
]

function parseThemeId(raw: string | null | undefined): ThemeId {
  return raw && raw in THEME_LOGO_COLORS ? (raw as ThemeId) : 'catppuccin-mocha'
}

function readStoredTheme(): ThemeId {
  try {
    return parseThemeId(localStorage.getItem(THEME_KEY))
  } catch {
    return 'catppuccin-mocha'
  }
}

function readStoredDownloadStats(): ApkDownloadStats | null {
  try {
    const raw = localStorage.getItem(APK_STATS_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ApkDownloadStats>
    if (
      typeof parsed.totalDownloads !== 'number' ||
      !Number.isFinite(parsed.totalDownloads) ||
      typeof parsed.latestVersion !== 'string' ||
      typeof parsed.latestDownloads !== 'number' ||
      !Array.isArray(parsed.breakdown)
    ) {
      return null
    }
    return {
      totalDownloads: Math.max(0, Math.floor(parsed.totalDownloads)),
      latestVersion: parsed.latestVersion,
      latestDownloads: Math.max(0, Math.floor(parsed.latestDownloads)),
      releasesWithApk: typeof parsed.releasesWithApk === 'number' ? parsed.releasesWithApk : parsed.breakdown.length,
      breakdown: parsed.breakdown,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    }
  } catch {
    return null
  }
}

function writeStoredDownloadStats(stats: ApkDownloadStats) {
  try {
    localStorage.setItem(APK_STATS_STORAGE_KEY, JSON.stringify(stats))
  } catch {
    // Ignore storage write errors.
  }
}

function incrementDownloadStats(stats: ApkDownloadStats, activeVersion: string): ApkDownloadStats {
  const matchedLatest = stats.latestVersion === activeVersion
  const nextBreakdown = stats.breakdown.map((entry, idx) => {
    if (entry.version === activeVersion || (idx === 0 && matchedLatest)) {
      return { ...entry, downloads: entry.downloads + 1 }
    }
    return entry
  })
  return {
    ...stats,
    totalDownloads: stats.totalDownloads + 1,
    latestDownloads: matchedLatest ? stats.latestDownloads + 1 : stats.latestDownloads,
    breakdown: nextBreakdown,
    updatedAt: Date.now(),
  }
}

function applyRootThemeClass(theme: ThemeId) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const item of DOWNLOAD_THEMES) {
    root.classList.remove(`theme-${item.value}`)
  }
  root.classList.add(`theme-${theme}`)
  root.dataset.theme = theme
  syncThemeFavicon(theme)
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
  const [theme, setTheme] = useState<ThemeId>(() => readStoredTheme())
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [release, setRelease] = useState<ApkReleaseMetadata>(() => ({
    ...DEFAULT_RELEASE_METADATA,
    ...initialMetadata,
  }))
  const [downloadStats, setDownloadStats] = useState<ApkDownloadStats | null>(() => readStoredDownloadStats())
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const [qrMode, setQrMode] = useState<'page' | 'apk'>('page')
  const [copiedField, setCopiedField] = useState<'sha256' | 'url' | null>(null)
  const paletteWrapRef = useRef<HTMLDivElement>(null)
  const trackedDownloadRef = useRef(false)

  useEffect(() => {
    applyRootThemeClass(theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Ignore storage write errors.
    }
  }, [theme])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY) {
        setTheme(parseThemeId(event.newValue))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!paletteOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (paletteWrapRef.current && !paletteWrapRef.current.contains(event.target as Node)) {
        setPaletteOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPaletteOpen(false)
        return
      }
      const num = Number(event.key)
      if (num >= 1 && num <= DOWNLOAD_THEMES.length) {
        event.preventDefault()
        setTheme(DOWNLOAD_THEMES[num - 1].value)
        setPaletteOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [paletteOpen])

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

      try {
        const ghRes = await fetch(GITHUB_RELEASES_API, {
          headers: { Accept: 'application/vnd.github+json' },
        })
        if (!ghRes.ok) return
        const payload = (await ghRes.json()) as GitHubReleaseResponse | GitHubReleaseResponse[]
        const releases = Array.isArray(payload) ? payload : [payload]
        if (cancelled) return

        const stats = aggregateApkDownloads(releases)
        if (stats.releasesWithApk > 0) {
          setDownloadStats(stats)
          writeStoredDownloadStats(stats)
        }

        const latest = findLatestApkRelease(releases)
        if (!latest?.asset.browser_download_url) return

        const { release: gh, asset: apkAsset } = latest
        const sha256 = extractSha256FromRelease(apkAsset, gh.body)
        const version = gh.tag_name ? gh.tag_name.replace(/^v/i, '') : undefined
        setRelease((curr) => ({
          ...curr,
          version: version || curr.version,
          fileName: apkAsset.name || curr.fileName,
          mirrorUrl: apkAsset.browser_download_url || curr.mirrorUrl || GITHUB_APK_LATEST_URL,
          releaseUrl: gh.html_url || curr.releaseUrl,
          sizeBytes: typeof apkAsset.size === 'number' && apkAsset.size > 0 ? apkAsset.size : curr.sizeBytes,
          sha256: sha256 || curr.sha256,
          publishedAt: gh.published_at ? gh.published_at.slice(0, 10) : curr.publishedAt,
        }))
      } catch {
        // Offline or API rate-limited — baked metadata and cached stats remain active.
      }
    }

    void hydrateReleaseMetadata()
    return () => { cancelled = true }
  }, [disableRemoteFetch])

  const resolvedDirectApkUrl = useMemo(() => {
    if (release.apkUrl && /^https?:\/\//i.test(release.apkUrl)) return release.apkUrl
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
      const base = import.meta.env.BASE_URL || '/'
      const baseOriginUrl = new URL(base.endsWith('/') ? base : `${base}/`, window.location.origin)
      const relativeTarget = (release.apkUrl || 'terminote-android.apk').replace(/^\.\//, '')
      return new URL(relativeTarget, baseOriginUrl).toString()
    }
    return PAGES_APK_URL
  }, [release.apkUrl])

  const qrTargetUrl = qrMode === 'apk' ? resolvedDirectApkUrl : resolvedPageUrl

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

  function recordOptimisticDownload() {
    setDownloadStats((curr) => {
      if (!curr) return curr
      const next = incrementDownloadStats(curr, release.version)
      writeStoredDownloadStats(next)
      return next
    })
  }

  function handlePrimaryDownloadClick() {
    if (trackedDownloadRef.current) return
    trackedDownloadRef.current = true
    recordOptimisticDownload()
    if (
      typeof fetch === 'function' &&
      isTrackableGitHubAssetUrl(release.mirrorUrl) &&
      release.mirrorUrl !== release.apkUrl
    ) {
      try {
        void fetch(release.mirrorUrl, {
          mode: 'no-cors',
          keepalive: true,
          cache: 'no-store',
        }).catch(() => undefined)
      } catch {
        // Ignore network errors — primary Pages download proceeds unaffected.
      }
    }
  }

  function handleMirrorDownloadClick() {
    if (trackedDownloadRef.current) return
    trackedDownloadRef.current = true
    recordOptimisticDownload()
  }

  const webAppHref = import.meta.env.BASE_URL || './'
  const downloadsSummary = useMemo(() => {
    if (!downloadStats) return '—'
    const totalLabel = `${formatDownloadCount(downloadStats.totalDownloads)} total`
    if (downloadStats.releasesWithApk > 1) {
      return `${totalLabel} · ${formatDownloadCount(downloadStats.latestDownloads)} on v${downloadStats.latestVersion}`
    }
    return totalLabel
  }, [downloadStats])

  return (
    <div className={`dl-page theme-${theme}`}>
      <header className="dl-header">
        <a className="dl-brand" href={webAppHref} aria-label="Open Terminote web app">
          <BrandLogo />
          <span>terminote</span>
        </a>
        <nav className="dl-nav" aria-label="Download page links">
          <div className="dl-palette-wrap" ref={paletteWrapRef}>
            <button
              type="button"
              className={`dl-nav-btn ${paletteOpen ? 'active' : ''}`}
              aria-label="Color palette"
              aria-haspopup="menu"
              aria-expanded={paletteOpen}
              onClick={() => setPaletteOpen((open) => !open)}
            >
              [palette]
            </button>
            {paletteOpen && (
              <div className="dl-palette-menu" role="menu" aria-label="Color palette">
                {DOWNLOAD_THEMES.map((item, idx) => (
                  <button
                    key={item.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={theme === item.value}
                    className={theme === item.value ? 'active' : undefined}
                    onClick={() => {
                      setTheme(item.value)
                      setPaletteOpen(false)
                    }}
                  >
                    <span>{`[${item.label.replace(' · ', ' ').toLowerCase()}]`}</span>
                    <kbd>{idx + 1}</kbd>
                  </button>
                ))}
              </div>
            )}
          </div>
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
              {downloadStats && (
                <span className="dl-badge dl-badge-accent">
                  {`${formatDownloadCount(downloadStats.totalDownloads)} ${downloadStats.totalDownloads === 1 ? 'DOWNLOAD' : 'DOWNLOADS'}`}
                </span>
              )}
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
                onClick={handlePrimaryDownloadClick}
              >
                {`[download apk · v${release.version}]`}
              </a>
              <a
                className="dl-secondary-btn"
                href={release.mirrorUrl || release.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleMirrorDownloadClick}
              >
                [github mirror]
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
              <div className="dl-meta-span">
                <dt>Downloads</dt>
                <dd className="dl-downloads-cell">
                  <span>{downloadsSummary}</span>
                  {downloadStats && downloadStats.breakdown.length > 1 && (
                    <button
                      type="button"
                      className="dl-copy-btn"
                      aria-expanded={breakdownOpen}
                      aria-controls="dl-version-breakdown"
                      onClick={() => setBreakdownOpen((open) => !open)}
                    >
                      {breakdownOpen ? '[hide versions]' : '[by version]'}
                    </button>
                  )}
                </dd>
              </div>
            </dl>

            {downloadStats && breakdownOpen && downloadStats.breakdown.length > 1 && (
              <div id="dl-version-breakdown" className="dl-breakdown" aria-label="APK downloads by release version">
                <div className="dl-checksum-head">
                  <span>DOWNLOADS BY VERSION</span>
                  <span>{`${downloadStats.releasesWithApk} RELEASES`}</span>
                </div>
                <ul className="dl-breakdown-list">
                  {downloadStats.breakdown.map((item) => (
                    <li key={item.tag} className="dl-breakdown-row">
                      <a href={item.releaseUrl} target="_blank" rel="noopener noreferrer">
                        {item.tag}
                      </a>
                      <span className="dl-breakdown-date">{item.publishedAt || '—'}</span>
                      <strong className="dl-breakdown-count">{formatDownloadCount(item.downloads)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}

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
                  aria-selected={qrMode === 'page'}
                  className={qrMode === 'page' ? 'active' : undefined}
                  onClick={() => setQrMode('page')}
                >
                  [download page]
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrMode === 'apk'}
                  className={qrMode === 'apk' ? 'active' : undefined}
                  onClick={() => setQrMode('apk')}
                >
                  [direct apk]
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
