// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkForApkUpdate,
  dismissUpdateKey,
  isNewerApkRelease,
  isTrustedApkUrl,
  isUpdateDismissed,
} from './mobileUpdate'

afterEach(() => {
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('mobileUpdate', () => {
  it('detects version bumps and same-version buildId updates while ignoring matching builds', () => {
    expect(isNewerApkRelease('0.1.0-beta.8', '20270101180000', { version: '0.1.0-beta.9', buildId: '20270101180000' })).toBe(true)
    expect(isNewerApkRelease('0.1.0-beta.8', '20270101180000', { version: '0.1.0-beta.8', buildId: '20270101191500' })).toBe(true)
    expect(isNewerApkRelease('0.1.0-beta.8', '20270101180000', { version: '0.1.0-beta.8', buildId: '20270101180000' })).toBe(false)
    expect(isNewerApkRelease('0.1.0-beta.8', 'dev', { version: '0.1.0-beta.8', buildId: '20270101191500' })).toBe(false)
  })

  it('enforces trusted HTTPS APK URL allowlist', () => {
    expect(isTrustedApkUrl('https://syntaxboybe.github.io/terminote/terminote-android.apk')).toBe(true)
    expect(isTrustedApkUrl('https://github.com/syntaxboybe/terminote/releases/latest/download/terminote-android.apk')).toBe(true)
    expect(isTrustedApkUrl('https://evil.example.com/terminote-android.apk')).toBe(false)
    expect(isTrustedApkUrl('http://syntaxboybe.github.io/terminote/terminote-android.apk')).toBe(false)
  })

  it('fetches manifest, returns structured update when newer, and handles offline/untrusted gracefully', async () => {
    const sha = 'a'.repeat(64)
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({
        version: '0.1.0-beta.9',
        buildId: '20270102090000',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sizeBytes: 245000,
        sha256: sha,
      }), { status: 200 }),
    )

    const result = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.8',
      currentBuildId: '20270101180000',
      fetchImpl: fetchMock,
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.update?.version).toBe('0.1.0-beta.9')
      expect(result.update?.sha256).toBe(sha)
      expect(result.update?.apkUrl).toBe('https://syntaxboybe.github.io/terminote/terminote-android.apk')
    }

    // Rejects untrusted URLs
    const evilFetch = vi.fn(async () =>
      new Response(JSON.stringify({
        version: '9.9.9',
        apkUrl: 'https://evil.example.com/bad.apk',
      }), { status: 200 }),
    )
    expect(await checkForApkUpdate({
      currentVersion: '0.1.0-beta.8',
      currentBuildId: '20270101180000',
      fetchImpl: evilFetch,
    })).toMatchObject({ ok: false, reason: 'invalid' })

    // Falls back to raw.githubusercontent.com mirror when primary GitHub Pages URL fails
    const seenUrls: string[] = []
    const mirrorFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      seenUrls.push(url)
      if (url.includes('syntaxboybe.github.io')) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({
        version: '0.1.0-beta.8',
        buildId: '20270101191500',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sha256: sha,
      }), { status: 200 })
    })
    const recovered = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.8',
      currentBuildId: '20270101180000',
      fetchImpl: mirrorFetch,
    })
    expect(recovered.ok).toBe(true)
    expect(seenUrls.some((u) => u.includes('raw.githubusercontent.com'))).toBe(true)

    // Falls back to native Android manifest fetcher when WebView fetch fails
    const failFetch = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const nativeFallback = vi.fn(() => ({
      ok: true as const,
      body: JSON.stringify({
        version: '0.1.0-beta.9',
        buildId: '20270102100000',
        apkUrl: 'https://syntaxboybe.github.io/terminote/terminote-android.apk',
        sha256: sha,
      }),
    }))
    const viaNative = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.8',
      currentBuildId: '20270101180000',
      fetchImpl: failFetch,
      nativeFetchImpl: nativeFallback,
    })
    expect(viaNative.ok).toBe(true)
    if (viaNative.ok) expect(viaNative.update?.version).toBe('0.1.0-beta.9')

    // Returns structured network failure with exact diagnostic detail when all attempts fail
    const failedAll = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.8',
      currentBuildId: '20270101180000',
      fetchImpl: failFetch,
      nativeFetchImpl: () => ({ ok: false as const, error: 'SSLHandshakeException: Chain validation failed' }),
    })
    expect(failedAll.ok).toBe(false)
    if (!failedAll.ok) {
      expect(failedAll.reason).toBe('network')
      expect(failedAll.detail).toContain('Failed to fetch')
      expect(failedAll.detail).toContain('SSLHandshakeException')
    }
  })

  it('tracks session-dismissed update keys', () => {
    expect(isUpdateDismissed('apk:0.1.0-beta.9:123')).toBe(false)
    dismissUpdateKey('apk:0.1.0-beta.9:123')
    expect(isUpdateDismissed('apk:0.1.0-beta.9:123')).toBe(true)
    expect(isUpdateDismissed('apk:0.1.0-beta.10:456')).toBe(false)
  })

  it('prefers trusted GitHub Release mirrorUrl for in-app updates so downloads are counted, falling back to Pages apkUrl', async () => {
    const mirrorUrl = 'https://github.com/syntaxboybe/terminote/releases/download/v0.1.0-beta.10/terminote-android.apk'
    const pagesUrl = 'https://syntaxboybe.github.io/terminote/terminote-android.apk'
    const sha = 'b'.repeat(64)

    const withMirror = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.9',
      currentBuildId: '20270101170821',
      fetchImpl: vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: '0.1.0-beta.10',
            buildId: '20270102120000',
            apkUrl: pagesUrl,
            mirrorUrl,
            sha256: sha,
          }),
          { status: 200 },
        ),
      ),
    })
    expect(withMirror.ok).toBe(true)
    if (withMirror.ok) {
      expect(withMirror.update?.apkUrl).toBe(mirrorUrl)
    }

    const untrustedMirror = await checkForApkUpdate({
      currentVersion: '0.1.0-beta.9',
      currentBuildId: '20270101170821',
      fetchImpl: vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: '0.1.0-beta.10',
            buildId: '20270102120000',
            apkUrl: pagesUrl,
            mirrorUrl: 'https://evil.example.com/terminote-android.apk',
            sha256: sha,
          }),
          { status: 200 },
        ),
      ),
    })
    expect(untrustedMirror.ok).toBe(true)
    if (untrustedMirror.ok) {
      expect(untrustedMirror.update?.apkUrl).toBe(pagesUrl)
    }
  })
})
