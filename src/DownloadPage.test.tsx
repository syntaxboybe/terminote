// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APK_STATS_STORAGE_KEY, extractSha256FromRelease, formatApkSize, PAGES_APK_URL } from './apkRelease'
import DownloadPage from './DownloadPage'
import { GITHUB_PAGES_DOWNLOAD_URL } from './nativeBridge'

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.documentElement.className = ''
  vi.restoreAllMocks()
})

describe('DownloadPage (Android APK + QR code)', () => {
  it('renders download button, crisp SVG QR code, toggles direct APK vs download page QR, copies SHA-256, and passes axe audit', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const sha = 'a'.repeat(64)
    render(
      <DownloadPage
        disableRemoteFetch
        pageUrl={GITHUB_PAGES_DOWNLOAD_URL}
        initialMetadata={{
          version: '0.1.0-beta.8',
          sizeBytes: 1_950_000,
          sha256: sha,
        }}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Terminote for Android' })).toBeTruthy()
    const downloadLink = screen.getByRole('link', { name: /\[download apk · v0\.1\.0-beta\.8\]/i })
    expect(downloadLink.getAttribute('href')).toBe(PAGES_APK_URL)
    expect(screen.getByText('1.86 MB')).toBeTruthy()

    // QR code defaults to [download page] so mobile camera / Custom Tabs never stall on raw redirect
    const qrSvg = screen.getByRole('img', { name: /QR code to open Terminote Android download page/i })
    expect(qrSvg.querySelector('path')?.getAttribute('d')).toBeTruthy()
    expect(screen.getByText(GITHUB_PAGES_DOWNLOAD_URL)).toBeTruthy()

    // Toggle to [direct apk] QR mode (same-origin zero-redirect APK)
    fireEvent.click(screen.getByRole('tab', { name: '[direct apk]' }))
    expect(screen.getByRole('img', { name: /QR code to download Terminote APK/i })).toBeTruthy()
    expect(screen.getByText(PAGES_APK_URL)).toBeTruthy()

    // Copy SHA-256 checksum
    fireEvent.click(screen.getByRole('button', { name: 'Copy SHA-256 checksum' }))
    expect(writeText).toHaveBeenCalledWith(sha)
    await waitFor(() => expect(screen.getByText('[copied]')).toBeTruthy())

    // Passes axe accessibility audit
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('hydrates saved theme class from localStorage and switches palettes live via [palette]', async () => {
    localStorage.setItem('terminote.theme.v1', 'nord')
    render(<DownloadPage disableRemoteFetch pageUrl={GITHUB_PAGES_DOWNLOAD_URL} />)

    expect(document.querySelector('.dl-page')?.classList.contains('theme-nord')).toBe(true)
    expect(document.documentElement.classList.contains('theme-nord')).toBe(true)

    // Switch to Dracula via [palette] menu
    fireEvent.click(screen.getByRole('button', { name: 'Color palette' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /\[dracula\]/i }))

    expect(document.querySelector('.dl-page')?.classList.contains('theme-dracula')).toBe(true)
    expect(document.documentElement.classList.contains('theme-dracula')).toBe(true)
    expect(localStorage.getItem('terminote.theme.v1')).toBe('dracula')
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('hydrates live GitHub Releases metadata and aggregated download counts while expanding version breakdown', async () => {
    const mockSha = '0123456789abcdef'.repeat(4)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('apk-release.json')) {
        return new Response(JSON.stringify({ version: '0.1.0-beta.8', sizeBytes: 1_500_000 }), { status: 200 })
      }
      return new Response(
        JSON.stringify([
          {
            tag_name: 'v0.1.0-beta.9',
            html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
            published_at: '2027-01-02T00:00:00Z',
            assets: [
              {
                name: 'terminote-android.apk',
                browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
                size: 2_200_000,
                digest: `sha256:${mockSha}`,
                download_count: 14,
              },
              {
                name: 'terminote-v0.1.0-beta.9.apk',
                browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-v0.1.0-beta.9.apk',
                size: 2_200_000,
                download_count: 3,
              },
              {
                name: 'SHA256SUMS.txt',
                download_count: 99,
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
                size: 260_000,
                download_count: 25,
              },
            ],
          },
        ]),
        { status: 200 },
      )
    })

    render(<DownloadPage pageUrl={GITHUB_PAGES_DOWNLOAD_URL} />)
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /\[download apk · v0\.1\.0-beta\.9\]/i })).toBeTruthy()
    })
    expect(screen.getByText('2.10 MB')).toBeTruthy()
    expect(screen.getByText(mockSha)).toBeTruthy()
    expect(screen.getByText('42 DOWNLOADS')).toBeTruthy()
    expect(screen.getByText('42 total · 17 on v0.1.0-beta.9')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/repos/syntaxboybe/terminote/releases?per_page=100'),
      expect.any(Object),
    )

    // Toggle per-version breakdown
    const breakdownBtn = screen.getByRole('button', { name: /\[by version\]/i })
    expect(breakdownBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(breakdownBtn)
    expect(breakdownBtn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('v0.1.0-beta.8')).toBeTruthy()
    expect(screen.getByText('25')).toBeTruthy()
    expect((await axe.run(document.body)).violations).toEqual([])
  })

  it('falls back to cached localStorage download stats when offline or rate-limited', async () => {
    localStorage.setItem(
      APK_STATS_STORAGE_KEY,
      JSON.stringify({
        totalDownloads: 19,
        latestVersion: '0.1.0-beta.9',
        latestDownloads: 7,
        releasesWithApk: 2,
        breakdown: [
          { version: '0.1.0-beta.9', tag: 'v0.1.0-beta.9', downloads: 7, publishedAt: '2027-01-02', releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9' },
          { version: '0.1.0-beta.8', tag: 'v0.1.0-beta.8', downloads: 12, publishedAt: '2027-01-01', releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8' },
        ],
        updatedAt: 1798850000000,
      }),
    )
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'))

    render(<DownloadPage pageUrl={GITHUB_PAGES_DOWNLOAD_URL} />)
    expect(screen.getByText('19 DOWNLOADS')).toBeTruthy()
    expect(screen.getByText('19 total · 7 on v0.1.0-beta.9')).toBeTruthy()
  })

  it('counts GitHub Pages [download apk] clicks via deduplicated no-cors beacon without double-counting [github mirror]', async () => {
    const mirrorUrl = 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk'
    localStorage.setItem(
      APK_STATS_STORAGE_KEY,
      JSON.stringify({
        totalDownloads: 10,
        latestVersion: '0.1.0-beta.9',
        latestDownloads: 4,
        releasesWithApk: 2,
        breakdown: [
          { version: '0.1.0-beta.9', tag: 'v0.1.0-beta.9', downloads: 4, publishedAt: '2027-01-02', releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9' },
          { version: '0.1.0-beta.8', tag: 'v0.1.0-beta.8', downloads: 6, publishedAt: '2027-01-01', releaseUrl: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.8' },
        ],
        updatedAt: 1798850000000,
      }),
    )
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 200 }))

    render(
      <DownloadPage
        disableRemoteFetch
        pageUrl={GITHUB_PAGES_DOWNLOAD_URL}
        initialMetadata={{
          version: '0.1.0-beta.9',
          apkUrl: PAGES_APK_URL,
          mirrorUrl,
        }}
      />,
    )

    const primaryLink = screen.getByRole('link', { name: /\[download apk · v0\.1\.0-beta\.9\]/i })
    primaryLink.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(primaryLink)
    fireEvent.click(primaryLink)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(mirrorUrl, {
      mode: 'no-cors',
      keepalive: true,
      cache: 'no-store',
    })
    expect(screen.getByText('11 DOWNLOADS')).toBeTruthy()
    expect(screen.getByText('11 total · 5 on v0.1.0-beta.9')).toBeTruthy()

    // Clicking [github mirror] directly must NOT send an extra background beacon
    fetchMock.mockClear()
    const mirrorLink = screen.getByRole('link', { name: '[github mirror]' })
    mirrorLink.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(mirrorLink)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('formats sizes and extracts SHA-256 digests cleanly', () => {
    expect(formatApkSize(0)).toBe('Latest build')
    expect(formatApkSize(512 * 1024)).toBe('512 KB')
    expect(formatApkSize(2 * 1024 * 1024)).toBe('2.00 MB')
    const digest = 'f'.repeat(64)
    expect(extractSha256FromRelease({ digest: `sha256:${digest}` })).toBe(digest)
    expect(extractSha256FromRelease(undefined, `Checksum: ${digest}`)).toBe(digest)
    expect(extractSha256FromRelease(undefined, 'no hash')).toBe('')
  })
})
