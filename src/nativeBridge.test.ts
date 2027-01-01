// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  bytesToBase64,
  getApkDownloadPageUrl,
  GITHUB_PAGES_DOWNLOAD_URL,
  isAndroidApp,
  registerAndroidBackHandler,
  saveDownloadedFile,
  syncNativeThemeColors,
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

  it('falls back to browser Blob download and relative download.html URL on web', () => {
    expect(isAndroidApp()).toBe(false)
    expect(getApkDownloadPageUrl('/terminote/')).toBe('/terminote/download.html')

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
})
