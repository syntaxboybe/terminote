import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_RELEASE_METADATA, extractSha256FromRelease, formatApkSize, PAGES_APK_URL } from './apkRelease'
import type { ApkReleaseMetadata, GitHubReleaseResponse } from './apkRelease'
import BrandLogo from './BrandLogo'
import { syncThemeFavicon, THEME_LOGO_COLORS } from './brandLogoTheme'
import type { ThemeId } from './brandLogoTheme'
import { GITHUB_APK_LATEST_URL, GITHUB_PAGES_DOWNLOAD_URL } from './nativeBridge'
import { buildQrPathData, encodeQrMatrix } from './qr'

const THEME_KEY = 'terminote.theme.v1'
const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/syntaxboybe/terminote/releases/latest'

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
  const [qrMode, setQrMode] = useState<'page' | 'apk'>('page')
  const [copiedField, setCopiedField] = useState<'sha256' | 'url' | null>(null)
  const paletteWrapRef = useRef<HTMLDivElement>(null)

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
          mirrorUrl: apkAsset.browser_download_url || curr.mirrorUrl || GITHUB_APK_LATEST_URL,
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

  const resolvedDirectApkUrl = useMemo(() => {
    if (release.apkUrl && /^https?:\/\//i.test(release.apkUrl)) return release.apkUrl
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
      return new URL(release.apkUrl || './terminote-android.apk', window.location.href).toString()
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

  const webAppHref = import.meta.env.BASE_URL || './'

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
                href={release.mirrorUrl || release.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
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
