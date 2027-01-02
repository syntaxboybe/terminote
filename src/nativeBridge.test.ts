// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  bytesToBase64,
  canCaptureNativeCamera,
  canInstallNativeApkUpdate,
  canRecognizeNativeText,
  captureNativeCameraPhoto,
  fetchNativeUpdateManifest,
  getApkDownloadPageUrl,
  GITHUB_PAGES_DOWNLOAD_URL,
  isAndroidApp,
  recognizeNativeImageText,
  registerAndroidBackHandler,
  saveDownloadedFile,
  setNativeScreenOrientation,
  syncNativeThemeColors,
  triggerNativeApkUpdate,
} from './nativeBridge'

afterEach(() => {
  delete window.TerminoteNative
  delete window.__terminoteHandleBack
  vi.restoreAllMocks()
})

describe('nativeBridge', () => {
  it('routes downloads to window.TerminoteNative.saveFile when running in Android APK', () => {
    const saveFile = vi.fn(() => true)
    window.TerminoteNative = { saveFile }

    expect(isAndroidApp()).toBe(true)
    expect(getApkDownloadPageUrl('/')).toBe(GITHUB_PAGES_DOWNLOAD_URL)

    saveDownloadedFile('note.md', '# Hello', 'text/markdown;charset=utf-8')
    expect(saveFile).toHaveBeenCalledWith('note.md', 'text/markdown;charset=utf-8', bytesToBase64(new TextEncoder().encode('# Hello')))
  })

  it('falls back to browser Blob download and clean extensionless download URL on web', () => {
    expect(isAndroidApp()).toBe(false)
    expect(getApkDownloadPageUrl('/terminote/')).toBe('/terminote/download/')

    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    saveDownloadedFile('backup.json', '{}', 'application/json')
    expect(createUrl).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock')
  })

  it('syncs theme colors to native bridge and runs LIFO Android back handlers', () => {
    const setThemeColors = vi.fn()
    window.TerminoteNative = { setThemeColors }
    syncNativeThemeColors('#eff1f5', true)
    expect(setThemeColors).toHaveBeenCalledWith('#eff1f5', true)

    const outer = vi.fn(() => true)
    const inner = vi.fn(() => false)
    const offOuter = registerAndroidBackHandler(outer)
    const offInner = registerAndroidBackHandler(inner)

    expect(window.__terminoteHandleBack?.()).toBe(true)
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).toHaveBeenCalledTimes(1)

    offInner()
    offOuter()
    expect(window.__terminoteHandleBack).toBeUndefined()
  })

  it('preserves window.TerminoteNative as `this` receiver for Android WebView GinJavaBridge methods', () => {
    const calls: string[] = []
    const bridge = {
      saveFile(this: unknown, filename: string) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        calls.push(`save:${filename}`)
        return true
      },
      installApkUpdate(this: unknown, apkUrl: string, sha256: string) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        calls.push(`install:${apkUrl}:${sha256}`)
        return true
      },
      fetchUpdateManifest(this: unknown, manifestUrl: string) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        calls.push(`manifest:${manifestUrl}`)
        return '{"version":"0.1.0-beta.9"}'
      },
      setScreenOrientation(this: unknown, mode: string) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        calls.push(`orient:${mode}`)
        return true
      },
    }
    window.TerminoteNative = bridge

    expect(canInstallNativeApkUpdate()).toBe(true)
    expect(triggerNativeApkUpdate('https://syntaxboybe.github.io/terminote/terminote-android.apk', 'abc123')).toBe(true)
    expect(fetchNativeUpdateManifest('https://syntaxboybe.github.io/terminote/apk-release.json')).toEqual({
      ok: true,
      body: '{"version":"0.1.0-beta.9"}',
    })
    expect(setNativeScreenOrientation('landscape')).toBe(true)
    expect(setNativeScreenOrientation('portrait')).toBe(true)
    expect(setNativeScreenOrientation('auto')).toBe(true)
    saveDownloadedFile('note.md', '# Hi', 'text/markdown')

    expect(calls).toEqual([
      'install:https://syntaxboybe.github.io/terminote/terminote-android.apk:abc123',
      'manifest:https://syntaxboybe.github.io/terminote/apk-release.json',
      'orient:landscape',
      'orient:portrait',
      'orient:auto',
      'save:note.md',
    ])

    delete window.TerminoteNative
    expect(setNativeScreenOrientation('landscape')).toBe(false)
  })

  it('invokes native camera capture and ML Kit text recognition preserving bridge receiver', async () => {
    const bridge = {
      captureCameraPhoto(this: unknown) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        setTimeout(() => window.__terminoteCameraResult?.(true, 'data:image/jpeg;base64,ZmFrZQ=='), 0)
        return true
      },
      recognizeImageText(this: unknown, base64: string) {
        if (this !== bridge) throw new TypeError('Illegal invocation')
        setTimeout(
          () =>
            window.__terminoteOcrResult?.(
              true,
              JSON.stringify([{ lines: [{ text: `read:${base64.slice(0, 4)}`, height: 24 }] }]),
            ),
          0,
        )
        return true
      },
    }
    window.TerminoteNative = bridge

    expect(canCaptureNativeCamera()).toBe(true)
    expect(canRecognizeNativeText()).toBe(true)
    await expect(captureNativeCameraPhoto()).resolves.toBe('data:image/jpeg;base64,ZmFrZQ==')
    await expect(recognizeNativeImageText('ABCD1234')).resolves.toEqual([
      { lines: [{ text: 'read:ABCD', height: 24 }] },
    ])
  })
})
