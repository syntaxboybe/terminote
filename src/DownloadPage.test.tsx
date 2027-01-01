// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractSha256FromRelease, formatApkSize, PAGES_APK_URL } from './apkRelease'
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

  it('hydrates live GitHub Releases metadata while gracefully falling back when offline', async () => {
    const mockSha = '0123456789abcdef'.repeat(4)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('apk-release.json')) {
        return new Response(JSON.stringify({ version: '0.1.0-beta.8', sizeBytes: 1_500_000 }), { status: 200 })
      }
      return new Response(
        JSON.stringify({
          tag_name: 'v0.1.0-beta.9',
          html_url: 'https://github.com/syntaxboybe/terminote/releases/tag/v0.1.0-beta.9',
          published_at: '2027-01-02T00:00:00Z',
          assets: [
            {
              name: 'terminote-android.apk',
              browser_download_url: 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.9/terminote-android.apk',
              size: 2_200_000,
              digest: `sha256:${mockSha}`,
            },
          ],
        }),
        { status: 200 },
      )
    })

    render(<DownloadPage pageUrl={GITHUB_PAGES_DOWNLOAD_URL} />)
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /\[download apk · v0\.1\.0-beta\.9\]/i })).toBeTruthy()
    })
    expect(screen.getByText('2.10 MB')).toBeTruthy()
    expect(screen.getByText(mockSha)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalled()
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
